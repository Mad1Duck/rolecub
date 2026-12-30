/** CV, penilaian, dan bahan lamaran. Paling banyak dua panggilan Claude bersamaan; tidak ada yang diulang sendiri karena berbayar. */
import type Anthropic from "@anthropic-ai/sdk";
import { createHash, randomUUID } from "node:crypto";
import { type Draf, hariIni, type Jawaban, type StatusAi, type Susulan } from "@rolecub/core";
import { type Db, setelan } from "../db";
import { Galat } from "../galat";
import { bacaCv, buatKlien, cobaKunci, type Kontak, nilai, type Percakapan, pesanGalat, susul, susun, usulkanKriteria } from "./claude";
import { bacaFormulir } from "./formulir";

/** Mengunci key dengan akun Windows (safeStorage). Yang tersimpan di database hanya bentuk terkuncinya. */
export type Brankas = { kunci: (teks: string) => Promise<Buffer>; buka: (isi: Buffer) => Promise<string> };
type Tugas = { jenis: "nilai" | "draf" | "susulan"; id: string };
type BarisCv = { nama: string; berkas: Uint8Array; versi: string; diunggah: string; teks: string | null; kontak: string | null; fakta: string };
type BarisLowongan = { id: string; sistem: string; papan: string; judul: string; lokasi: string; bentuk: string; isi: string; link: string };

const KUNCI = "kunci_claude";
const SAMARAN = "kunci_claude_samaran";
const PARALEL = 2;
const sama = (a: Tugas) => (b: Tugas) => a.jenis === b.jenis && a.id === b.id;

export class Ai {
  private antre: Tugas[] = [];
  private jalan: Tugas[] = [];
  private gagal: StatusAi["gagal"] = [];
  private membaca?: Promise<{ teks: string }>;
  private klien?: Anthropic;
  private ditutup = false;
  private bekerja = new Set<Promise<void>>();

  constructor(private db: Db, private brankas: Brankas, private siarkan: (status: StatusAi) => void) {}

  cv = () => this.db.prepare("SELECT * FROM cv").get() as BarisCv | undefined;
  kontak = (): Kontak | null => JSON.parse(this.cv()?.kontak ?? "null");

  status(): StatusAi {
    const cv = this.cv();
    const kunci = setelan.baca(this.db, SAMARAN);
    const id = (jenis: Tugas["jenis"]) => [...this.jalan, ...this.antre].filter((t) => t.jenis === jenis).map((t) => t.id);
    return {
      siap: !!kunci,
      kunci,
      membaca: !!this.membaca,
      cv: cv ? { nama: cv.nama, fakta: cv.fakta, diunggah: cv.diunggah, teks: cv.teks } : null,
      menilai: id("nilai"),
      menyusun: id("draf"),
      menyusul: id("susulan"),
      gagal: this.gagal,
    };
  }

  private kabari() {
    const status = this.status();
    this.siarkan(status);
    return status;
  }

  /** Akun berganti: yang masih menunggu dibatalkan. Selesai sesudah yang sedang dikerjakan (dan dibayar) tersimpan, tanpa siaran. */
  async tutup() {
    this.antre = [];
    this.ditutup = true;
    await Promise.allSettled([...this.bekerja, this.membaca]);
  }

  // ---- key ----

  async pasangKunci(kunci: string) {
    try {
      await cobaKunci(kunci);
    } catch (error) {
      throw new Galat(400, pesanGalat(error));
    }
    const terkunci = (await this.brankas.kunci(kunci)).toString("base64");
    setelan.tulis(this.db, KUNCI, terkunci);
    setelan.tulis(this.db, SAMARAN, `••••${kunci.slice(-4)}`);
    this.klien = undefined;
    this.gagal = [];
    this.bacaSekarang();
    return this.kabari();
  }

  hapusKunci() {
    setelan.tulis(this.db, KUNCI, null);
    setelan.tulis(this.db, SAMARAN, null);
    this.klien = undefined;
    this.antre = [];
    return this.kabari();
  }

  private async sambung() {
    if (this.klien) return this.klien;
    const isi = setelan.baca(this.db, KUNCI);
    if (!isi) throw new Error("API key Claude belum dipasang");
    let kunci: string;
    try {
      kunci = await this.brankas.buka(Buffer.from(isi, "base64"));
    } catch {
      throw new Error("API key tidak bisa dibuka di akun Windows ini. Pasang ulang.");
    }
    return (this.klien = buatKlien(kunci));
  }

  // ---- CV ----

  simpanCv(nama: string, berkas: Buffer) {
    const versi = createHash("sha256").update(berkas).digest("hex").slice(0, 16);
    // berkas yang sama tidak dibaca (dan dibayar) dua kali
    this.db
      .prepare(`INSERT INTO cv(satu,nama,berkas,versi,diunggah) VALUES(1,?1,?2,?3,?4) ON CONFLICT(satu) DO UPDATE SET nama=?1, berkas=?2, diunggah=?4,
        teks=CASE WHEN versi=?3 THEN teks END, kontak=CASE WHEN versi=?3 THEN kontak END, versi=?3`)
      .run(nama, berkas, versi, new Date().toISOString());
    this.gagal = this.gagal.filter((g) => g.jenis !== "cv");
    this.bacaSekarang();
    return this.kabari();
  }

  ubahCv(isi: { fakta: string; teks?: string }) {
    const cv = this.cv();
    if (!cv) throw new Galat(404, "Belum ada CV");
    // selama belum dibaca, teksnya ditentukan Claude
    this.db.prepare("UPDATE cv SET fakta=?, teks=?").run(isi.fakta, cv.teks && isi.teks ? isi.teks : cv.teks);
    return this.kabari();
  }

  hapusCv() {
    this.db.exec("DELETE FROM cv");
    this.antre = [];
    return this.kabari();
  }

  /** Baca begitu CV dan key tersedia, supaya kesalahannya terlihat sebelum dipakai menilai. */
  private bacaSekarang() {
    if (this.cv() && !this.cv()!.teks && setelan.baca(this.db, SAMARAN)) void this.teksCv().catch(() => {});
  }

  /** Teks CV. PDF-nya hanya dikirim sekali, walau beberapa pekerjaan memintanya bersamaan. */
  private teksCv(): Promise<{ teks: string }> {
    const cv = this.cv();
    if (!cv) return Promise.reject(new Error("CV sudah dihapus"));
    if (cv.teks) return Promise.resolve({ teks: cv.teks });
    if (this.membaca) return this.membaca;
    this.gagal = this.gagal.filter((g) => g.jenis !== "cv");
    const kerja = (async () => {
      try {
        const { teks, kontak } = await bacaCv(await this.sambung(), cv.berkas);
        // CV bisa saja sudah diganti selagi dibaca
        const { changes } = this.db.prepare("UPDATE cv SET teks=?, kontak=? WHERE versi=?").run(teks, JSON.stringify(kontak), cv.versi);
        if (!changes) throw new Error("CV diganti selagi dibaca. Coba lagi.");
        return { teks };
      } catch (error) {
        const pesan = pesanGalat(error);
        this.gagal = [...this.gagal.filter((g) => g.jenis !== "cv"), { jenis: "cv", id: "", pesan }];
        throw new Error(pesan);
      } finally {
        this.membaca = undefined;
        if (!this.ditutup) this.kabari();
        // yang baru diunggah selagi yang lama dibaca
        if (!this.ditutup && this.cv() && this.cv()!.versi !== cv.versi) this.bacaSekarang();
      }
    })();
    this.membaca = kerja;
    this.kabari();
    return kerja;
  }

  // ---- kriteria ----

  /** Usulan isi satu pencarian, dari permintaan pengguna dan CV kalau ada. */
  async kriteria(permintaan: string, sekarang: unknown) {
    if (!setelan.baca(this.db, SAMARAN)) throw new Galat(409, "API key Claude belum dipasang");
    const cv = this.cv();
    if (!permintaan && !cv) throw new Galat(400, "Tulis dulu pekerjaan yang kamu cari, atau unggah CV");
    try {
      const milik = cv ? { ...(await this.teksCv()), fakta: cv.fakta } : null;
      return await usulkanKriteria(await this.sambung(), milik, permintaan, sekarang);
    } catch (error) {
      throw new Galat(503, pesanGalat(error));
    }
  }

  // ---- pekerjaan ----

  private siap() {
    if (!setelan.baca(this.db, SAMARAN)) throw new Galat(409, "API key Claude belum dipasang");
    const cv = this.cv();
    if (!cv) throw new Galat(409, "Unggah CV dulu");
    return cv;
  }

  /** Yang sudah dinilai dengan CV sekarang dilewati. */
  nilai(daftar: string[]) {
    const { versi } = this.siap();
    const perlu = this.db.prepare("SELECT l.id FROM lowongan l LEFT JOIN kecocokan k ON k.id=l.id AND k.versi=? WHERE l.id=? AND k.id IS NULL");
    for (const id of daftar) if (perlu.get(versi, id)) this.tambah({ jenis: "nilai", id });
    return this.kabari();
  }

  susun = (id: string) => this.tulis("draf", id);
  /** Draf follow up dari CV, lowongan, dan email terakhir dengan perusahaannya. */
  susul = (id: string) => this.tulis("susulan", id);

  private tulis(jenis: "draf" | "susulan", id: string) {
    this.siap();
    if (!this.db.prepare("SELECT 1 FROM lowongan WHERE id=?").get(id)) throw new Galat(404, "Lowongan tidak ditemukan");
    this.tambah({ jenis, id });
    return this.kabari();
  }

  /** Klik ganda tidak membayar dua kali. Draf didahulukan karena sedang ditunggu. */
  private tambah(tugas: Tugas) {
    this.gagal = this.gagal.filter((g) => !(g.jenis === tugas.jenis && g.id === tugas.id));
    if ([...this.antre, ...this.jalan].some(sama(tugas))) return;
    if (tugas.jenis !== "nilai") this.antre.unshift(tugas);
    else this.antre.push(tugas);
    this.lanjut();
  }

  private lanjut() {
    while (this.jalan.length < PARALEL && this.antre.length) {
      const tugas = this.antre.shift()!;
      this.jalan.push(tugas);
      const kerja = this.kerjakan(tugas)
        .catch((error) => void this.gagal.push({ ...tugas, pesan: pesanGalat(error) }))
        .finally(() => {
          this.bekerja.delete(kerja);
          this.jalan = this.jalan.filter((t) => t !== tugas);
          if (this.ditutup) return;
          this.lanjut();
          this.kabari();
        });
      this.bekerja.add(kerja);
    }
  }

  private async kerjakan({ jenis, id }: Tugas) {
    const { teks } = await this.teksCv();
    const cv = this.cv();
    const l = this.db.prepare("SELECT * FROM lowongan WHERE id=?").get(id) as BarisLowongan | undefined;
    if (!cv || !l) return;
    const isi = { judul: l.judul, perusahaan: l.papan, lokasi: l.lokasi, bentuk: l.bentuk || null, isi: l.isi };
    const milik = { teks, fakta: cv.fakta };
    if (jenis === "susulan") {
      const h = await susul(await this.sambung(), milik, isi, this.percakapan(id));
      // bisa saja berhenti dilacak selagi ditulis
      this.db.prepare("INSERT OR REPLACE INTO susulan SELECT ?1,?2,?3,?4 WHERE EXISTS(SELECT 1 FROM lamaran WHERE id=?1)").run(id, h.perihal, h.isi, randomUUID());
      return;
    }
    const [klien, formulir] = await Promise.all([this.sambung(), bacaFormulir(l)]);
    if (jenis === "nilai") {
      const h = await nilai(klien, milik, isi, formulir);
      this.db.prepare("INSERT OR REPLACE INTO kecocokan VALUES(?,?,?,?,?,?)").run(id, cv.versi, h.skor, h.ringkas, JSON.stringify(h.kuat), JSON.stringify(h.kurang));
    } else {
      const h = await susun(klien, milik, isi, formulir);
      this.db.prepare("INSERT OR REPLACE INTO draf VALUES(?,?,?,?,?)").run(id, cv.versi, h.surat, JSON.stringify(h.jawaban), formulir ? 1 : 0);
    }
  }

  private percakapan(id: string): Percakapan {
    const m = this.db.prepare("SELECT tahap, dilamar_pada FROM lamaran WHERE id=?").get(id) as { tahap: string; dilamar_pada: string | null } | undefined;
    if (!m) throw new Error("Lowongan ini tidak lagi dilacak");
    const email = this.db.prepare("SELECT waktu, dari, perihal, substr(isi, 1, 2000) isi FROM email WHERE lowongan=? ORDER BY waktu DESC LIMIT 5").all(id) as Percakapan["email"];
    return { tahap: m.tahap, dilamar: m.dilamar_pada, hariIni: hariIni(), email: email.reverse() };
  }

  ubahSusulan(id: string, { perihal, isi }: Susulan) {
    if (!this.db.prepare("UPDATE susulan SET perihal=?, isi=? WHERE lowongan=?").run(perihal, isi, id).changes) throw new Galat(404, "Belum ada follow up");
  }

  // ---- draf ----

  draf(id: string): Draf | null {
    const d = this.db.prepare("SELECT * FROM draf WHERE id=?").get(id) as { versi: string; surat: string; jawaban: string; formulir: number } | undefined;
    return d ? { surat: d.surat, jawaban: JSON.parse(d.jawaban), formulir: !!d.formulir, usang: d.versi !== this.cv()?.versi } : null;
  }

  ubahDraf(id: string, { surat, isi }: { surat: string; isi: string[] }) {
    const lama = this.draf(id);
    if (!lama) throw new Galat(404, "Belum ada draf");
    if (lama.jawaban.length !== isi.length) throw new Galat(409, "Drafnya sudah disusun ulang. Buka lagi lowongannya.");
    const jawaban: Jawaban[] = lama.jawaban.map((j, i) => ({ ...j, isi: isi[i]! }));
    this.db.prepare("UPDATE draf SET surat=?, jawaban=? WHERE id=?").run(surat, JSON.stringify(jawaban), id);
  }
}
