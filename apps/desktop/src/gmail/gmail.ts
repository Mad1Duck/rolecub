/** Gmail dengan izin baca saja. Yang diambil hanya email tentang lamaran yang dilacak; semuanya disimpan di laptop ini. */
import { createHash, randomBytes } from "node:crypto";
import type { Email, EmailLowongan, EmailTerlacak, StatusGmail } from "@rolecub/core";
import type { Brankas } from "../ai/ai";
import { type Db, setelan, transaksi } from "../db";
import { Galat } from "../galat";
import { bukaPintu, type Pintu } from "../pintu";
import { alamatBalas, ISI_MAKS, type Pesan, type Surat, uraikanPesan } from "./baca";

const IZIN = "https://www.googleapis.com/auth/gmail.readonly";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const TOKEN = "https://oauth2.googleapis.com/token";
const JEDA = 30 * 60_000;
const BATAS_IZIN = 5 * 60_000;
const BATAS_MINTA = 30_000;
/** Email terbaru yang diperiksa per lamaran. */
const PER_LAMARAN = 25;
/** Email terbaru di daftar gabungan. */
const DAFTAR_MAKS = 100;
/** Lamaran bisa dicatat beberapa hari sesudah dikirim. */
const MUNDUR = 3 * 86_400_000;
const IZIN_TERSIMPAN = "gmail_izin";
const ALAMAT = "gmail_alamat";
const DIPERIKSA = "gmail_diperiksa";

/** Identitas Rolecub di Google, ditanam saat aplikasi dibangun (scripts/build.mjs). */
export type Klien = { id: string; rahasia: string };
type BarisEmail = Omit<Surat, "masuk"> & { masuk: number };
type Lacak = { id: string; papan: string; judul: string; dilamar_pada: string | null; kata: string | null };

const LOKER = ["greenhouse.io", "greenhouse-mail.io", "lever.co", "ashbyhq.com", "workable.com", "workablemail.com", "recruitee.com"];
const IKLAN = ["linkedin.com", "indeed.com", "glassdoor.com", "jobstreet.com", "glints.com"];
/** Nama papan sering berupa kode: "acme-labs", "acmecareers". */
export const kataAwal = (papan: string) => papan.replace(/[-_.+%]+/g, " ").replace(/(?<=\w{3}) ?(careers?|jobs|hq|inc)$/i, "").trim() || papan;

export function pencarian(kata: string, sejak: string) {
  const bersih = kata.replace(/["(){}\\]/g, " ").replace(/\s+/g, " ").trim();
  const ragam = [...new Set([bersih, bersih.replace(/ /g, "")])].map((k) => `"${k}"`);
  const cocok = ragam.flatMap((k) => [`from:${k}`, `to:${k}`, `subject:${k}`, `(from:(${LOKER.join(" OR ")}) ${k})`]);
  return `after:${Math.floor((Date.parse(sejak) - MUNDUR) / 1000)} -from:(${IKLAN.join(" OR ")}) -in:chats -in:drafts (${cocok.join(" OR ")})`;
}

/** Izinnya dicabut atau habis: tidak dicoba lagi sampai disambungkan ulang. */
class IzinHabis extends Galat {
  constructor() {
    super(409, "Izin Gmail habis. Sambungkan lagi supaya balasan baru terlihat.");
  }
}

type Alat = { klien: Klien | null; db: Db; brankas: Brankas; bukaBrowser: (alamat: string) => Promise<unknown>; siarkan: (status: StatusGmail) => void; kini?: () => number };

export class Gmail {
  private pintu?: Pintu & { alamat: string };
  private akses?: { token: string; sampai: number };
  private berjalan?: Promise<void>;
  private pesan = "";
  private habis = false;
  private mati = false;
  private versi = 0;
  private batal = new AbortController();
  private kini: () => number;

  constructor(private alat: Alat) {
    this.kini = alat.kini ?? Date.now;
  }

  private baca = (kunci: string) => setelan.baca(this.alat.db, kunci);
  private tulis = (kunci: string, nilai: string | null) => setelan.tulis(this.alat.db, kunci, nilai);
  private get ditutup() {
    return this.mati || this.batal.signal.aborted;
  }

  status = (): StatusGmail => ({
    alamat: this.baca(ALAMAT),
    menunggu: !!this.pintu,
    memeriksa: !!this.berjalan,
    diperiksa: this.baca(DIPERIKSA),
    pesan: this.pesan,
    versi: this.versi,
  });

  private kabari() {
    const status = this.status();
    if (!this.ditutup) this.alat.siarkan(status);
    return status;
  }

  /** Selesai sesudah pemeriksaan yang berjalan berhenti menyentuh database. */
  async tutup() {
    this.mati = true;
    this.batal.abort();
    this.pintu?.tutup();
    this.pintu = undefined;
    await this.berjalan;
  }

  // ---- izin ----

  private async simpanTerkunci(kunci: string, isi: string) {
    const terkunci = (await this.alat.brankas.kunci(isi)).toString("base64");
    if (this.ditutup) throw new Error("Akun berganti");
    this.tulis(kunci, terkunci);
  }

  private async bukaTerkunci(kunci: string) {
    const isi = this.baca(kunci);
    if (!isi) throw new Galat(409, "Gmail belum tersambung");
    try {
      return await this.alat.brankas.buka(Buffer.from(isi, "base64"));
    } catch {
      throw new IzinHabis();
    }
  }

  private klien() {
    if (!this.alat.klien) throw new Galat(409, "Versi ini belum terdaftar di Google, jadi Gmail belum bisa disambungkan.");
    return this.alat.klien;
  }

  /** Browser yang mengurus izinnya; Rolecub tidak pernah melihat sandi Google. */
  async sambung() {
    const klien = this.klien();
    this.pesan = "";
    if (!this.pintu) {
      const [rahasia, tanda] = [randomBytes(32).toString("base64url"), randomBytes(16).toString("base64url")];
      const pintu = await bukaPintu({
        milik: (q) => q.get("state") === tanda && (q.has("code") || q.has("error")),
        terima: async (q) => {
          if (!q.get("code")) throw new Error("Izin Gmail belum diberikan.");
          await this.tukar(klien, q.get("code")!, rahasia, `http://127.0.0.1:${pintu.port}`);
        },
        gagal: (pesan) => this.berhenti(pesan),
        berhasil: "Gmail tersambung",
        batas: BATAS_IZIN,
      });
      const isi = { client_id: klien.id, redirect_uri: `http://127.0.0.1:${pintu.port}`, response_type: "code", scope: IZIN, state: tanda, code_challenge: createHash("sha256").update(rahasia).digest("base64url"), code_challenge_method: "S256", access_type: "offline", prompt: "consent" };
      this.pintu = { ...pintu, alamat: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(isi)}` };
    }
    await this.alat.bukaBrowser(this.pintu.alamat).catch(() => this.berhenti("Browser tidak bisa dibuka."));
    return this.kabari();
  }

  berhenti(pesan = "") {
    this.pintu?.tutup();
    this.pintu = undefined;
    this.pesan = pesan;
    return this.kabari();
  }

  private async tukar(klien: Klien, code: string, code_verifier: string, redirect_uri: string) {
    const hasil = await this.mintaToken(klien, { grant_type: "authorization_code", code, code_verifier, redirect_uri });
    // kotak izinnya bisa tidak dicentang
    if (!hasil.scope?.split(" ").includes(IZIN) || !hasil.refresh_token) throw new Error("Izin membaca Gmail belum dicentang. Coba lagi.");
    this.akses = { token: hasil.access_token, sampai: this.kini() + hasil.expires_in * 1000 };
    const { emailAddress } = await this.ambil<{ emailAddress: string }>("/profile");
    await this.simpanTerkunci(IZIN_TERSIMPAN, hasil.refresh_token);
    if (this.baca(ALAMAT) !== emailAddress) this.kosongkan();
    this.tulis(ALAMAT, emailAddress);
    this.habis = false;
    this.berhenti();
    this.mulai();
  }

  private kosongkan() {
    this.alat.db.exec("DELETE FROM email");
    this.tulis(DIPERIKSA, null);
    this.versi++;
  }

  /** Izinnya dicabut di Google, dan semua email dihapus dari laptop ini. */
  async putuskan() {
    const izin = await this.bukaTerkunci(IZIN_TERSIMPAN).catch(() => null);
    this.batal.abort();
    await this.berjalan;
    if (this.mati) return this.status();
    this.batal = new AbortController();
    this.kosongkan();
    this.tulis(IZIN_TERSIMPAN, null);
    this.tulis(ALAMAT, null);
    this.akses = undefined;
    this.habis = false;
    // tanpa internet: izinnya masih tercatat di akun Google, tetapi laptop ini sudah tidak menyimpannya
    if (izin) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: izin }), signal: AbortSignal.timeout(10_000) }).catch(() => {});
    return this.berhenti();
  }

  private async mintaToken(klien: Klien, isi: Record<string, string>) {
    const res = await this.kirim(TOKEN, { method: "POST", body: new URLSearchParams({ client_id: klien.id, client_secret: klien.rahasia, ...isi }) });
    const data = (await res.json().catch(() => ({}))) as { access_token: string; expires_in: number; refresh_token?: string; scope?: string; error?: string };
    if (data.error === "invalid_grant") throw new IzinHabis();
    if (data.error === "invalid_client") throw new Galat(409, "Pendaftaran Rolecub di Google tidak berlaku lagi. Perbarui aplikasinya.");
    if (!res.ok || !data.access_token) throw new Galat(503, "Google sedang bermasalah. Coba lagi nanti.");
    return data;
  }

  private async kirim(alamat: string, isi: RequestInit) {
    try {
      return await fetch(alamat, { ...isi, redirect: "error", signal: AbortSignal.any([this.batal.signal, AbortSignal.timeout(BATAS_MINTA)]) });
    } catch {
      throw new Galat(503, "Gmail tidak bisa dihubungi. Periksa internet.");
    }
  }

  private async ambil<T>(alamat: string, ulang = true): Promise<T> {
    if (!this.akses || this.akses.sampai < this.kini() + 60_000) {
      const hasil = await this.mintaToken(this.klien(), { grant_type: "refresh_token", refresh_token: await this.bukaTerkunci(IZIN_TERSIMPAN) });
      this.akses = { token: hasil.access_token, sampai: this.kini() + hasil.expires_in * 1000 };
    }
    const res = await this.kirim(API + alamat, { headers: { authorization: `Bearer ${this.akses.token}` } });
    if (res.ok) return res.json() as Promise<T>;
    const galat = await res.text().catch(() => "");
    if (res.status === 401) {
      this.akses = undefined;
      if (ulang) return this.ambil(alamat, false);
      throw new IzinHabis();
    }
    if (/accessNotConfigured|SERVICE_DISABLED/.test(galat)) throw new Galat(409, "Gmail API belum diaktifkan untuk Rolecub di Google Cloud.");
    throw new Galat(503, "Gmail sedang bermasalah. Dicoba lagi nanti.");
  }

  // ---- pemeriksaan ----

  periksa() {
    if (!this.baca(ALAMAT) || this.berjalan || this.habis) return;
    if (this.pesan || this.kini() - Date.parse(this.baca(DIPERIKSA) ?? "1970-01-01") >= JEDA) this.mulai();
  }

  mulai() {
    if (!this.baca(ALAMAT)) throw new Galat(409, "Gmail belum tersambung");
    if (!this.berjalan) {
      const mulai = new Date(this.kini()).toISOString();
      this.berjalan = this.jalankan()
        .then(() => {
          if (this.ditutup) return;
          this.tulis(DIPERIKSA, mulai);
          this.pesan = "";
          // hitungan hari tanpa balasan ikut maju
          this.versi++;
        })
        .catch((error: Error) => {
          if (this.ditutup) return;
          if (!(error instanceof Galat)) console.error(error);
          this.habis = error instanceof IzinHabis;
          this.pesan = error instanceof Galat ? error.message : "Email tidak bisa diperiksa";
        })
        .finally(() => {
          this.berjalan = undefined;
          this.kabari();
        });
    }
    return this.kabari();
  }

  private async jalankan() {
    const { db } = this.alat;
    db.exec("DELETE FROM email WHERE lowongan NOT IN (SELECT id FROM lamaran WHERE tahap NOT IN ('disimpan','dilewati'))");
    const lamaran = db.prepare("SELECT l.id, l.papan, l.judul, m.dilamar_pada, k.kata FROM lamaran m JOIN lowongan l ON l.id=m.id LEFT JOIN kata_email k ON k.lowongan=l.id WHERE m.tahap NOT IN ('disimpan','dilewati')").all() as Lacak[];
    // dua lamaran di satu perusahaan memakai pesan yang sama
    const surat = new Map<string, Surat>();
    for (const l of lamaran) {
      const q = pencarian(l.kata ?? kataAwal(l.papan), l.dilamar_pada ?? new Date(this.kini()).toISOString());
      const { messages = [] } = await this.ambil<{ messages?: { id: string }[] }>(`/messages?${new URLSearchParams({ q, maxResults: String(PER_LAMARAN) })}`);
      const saudara = lamaran.filter((x) => x.papan === l.papan && x.judul !== l.judul).map((x) => x.judul.toLowerCase());
      for (const { id } of messages) {
        if (this.ditutup) return;
        if (db.prepare("SELECT 1 FROM email WHERE lowongan=? AND id=?").get(l.id, id)) continue;
        if (!surat.has(id)) surat.set(id, uraikanPesan(await this.ambil<Pesan>(`/messages/${encodeURIComponent(id)}?format=full`)));
        if (this.ditutup) return;
        const s = surat.get(id)!;
        const teks = `${s.perihal}\n${s.isi}`.toLowerCase();
        if (!teks.includes(l.judul.toLowerCase()) && saudara.some((judul) => teks.includes(judul))) continue;
        // kata pencarian atau lamarannya bisa berubah selagi diunduh
        db.prepare(`INSERT OR IGNORE INTO email(lowongan,id,utas,waktu,masuk,dari,balas,perihal,isi,jenis) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10
          WHERE EXISTS(SELECT 1 FROM lamaran WHERE id=?1) AND (SELECT kata FROM kata_email WHERE lowongan=?1) IS ?11`)
          .run(l.id, s.id, s.utas, s.waktu, s.masuk ? 1 : 0, s.dari, s.balas, s.perihal, s.isi, s.jenis, l.kata);
      }
      if (this.ditutup) return;
    }
  }

  // ---- menampilkan email ----

  private link = (utas: string) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(this.baca(ALAMAT) ?? "")}#all/${encodeURIComponent(utas)}`;
  private tampil = (e: BarisEmail): Email => ({ id: e.id, waktu: e.waktu, masuk: !!e.masuk, dari: e.dari, perihal: e.perihal, cuplikan: e.isi.replace(/\s+/g, " ").slice(0, 240), isi: e.isi, terpotong: e.isi.length >= ISI_MAKS, jenis: e.jenis, link: this.link(e.utas) });

  /** Email semua lamaran, yang terbaru di atas. Yang cocok ke beberapa lamaran tampil sekali. */
  semua(): EmailTerlacak[] {
    const baris = this.alat.db.prepare("SELECT e.*, l.judul, l.papan FROM email e JOIN lowongan l ON l.id=e.lowongan GROUP BY e.id ORDER BY e.waktu DESC LIMIT ?").all(DAFTAR_MAKS) as (BarisEmail & { judul: string; papan: string })[];
    return baris.map((e) => ({ ...this.tampil(e), judul: e.judul, perusahaan: e.papan }));
  }

  email(id: string): EmailLowongan {
    const { db } = this.alat;
    const l = db.prepare("SELECT l.papan, k.kata FROM lowongan l LEFT JOIN kata_email k ON k.lowongan=l.id WHERE l.id=?").get(id) as { papan: string; kata: string | null } | undefined;
    if (!l) throw new Galat(404, "Lowongan tidak ditemukan");
    const baris = db.prepare("SELECT * FROM email WHERE lowongan=? ORDER BY waktu DESC").all(id) as BarisEmail[];
    const dibalas = baris.find((e) => e.masuk && alamatBalas(e.balas));
    return {
      kata: l.kata ?? kataAwal(l.papan),
      email: baris.map(this.tampil),
      susulan: (db.prepare("SELECT perihal, isi, versi FROM susulan WHERE lowongan=?").get(id) as EmailLowongan["susulan"] | undefined) ?? null,
      balas: dibalas ? { kepada: alamatBalas(dibalas.balas)!, link: this.link(dibalas.utas) } : null,
    };
  }

  /** Nama perusahaan di email bisa berbeda dari kode papannya. */
  ubahKata(id: string, kata: string) {
    const lama = this.email(id).kata;
    if (kata !== lama)
      transaksi(this.alat.db, () => {
        this.alat.db.prepare("INSERT OR REPLACE INTO kata_email VALUES(?,?)").run(id, kata);
        this.alat.db.prepare("DELETE FROM email WHERE lowongan=?").run(id);
      });
    // yang sedang berjalan masih memakai kata lama
    if (this.berjalan) void this.berjalan.then(() => !this.ditutup && this.baca(ALAMAT) && this.mulai());
    else this.mulai();
    this.versi++;
    return this.kabari();
  }

  /** Usul tahapnya sudah diterima atau diabaikan. */
  tanggapi(id: string) {
    this.alat.db.prepare("UPDATE email SET diurus=1 WHERE lowongan=?").run(id);
    this.versi++;
    return this.kabari();
  }
}

