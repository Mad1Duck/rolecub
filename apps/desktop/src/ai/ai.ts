/** CV, penilaian, dan bahan lamaran. Paling banyak dua panggilan Claude bersamaan; tidak ada yang diulang sendiri karena berbayar. */
import type Anthropic from "@anthropic-ai/sdk";
import { createHash, randomUUID } from "node:crypto";
import { biaya, DAFTAR_MODEL, type Draf, hariIni, type Jawaban, MODEL, type Model, type Pertanyaan, type PilihanModel, type StatusAi, type Susulan, type Taksiran } from "@rolecub/core";
import type { z } from "zod";
import { type Db, setelan, transaksi } from "../db";
import { Galat } from "../galat";
import { bacaUsulan } from "../usulan";
import type { drafSchema, nilaiSchema } from "./aturan";
import { bacaCv, buatKlien, cobaKunci, type Kontak, nilai, type Percakapan, type Pemakai, pesanGalat, rapikanDraf, rapikanNilai, susul, susun, taksirMasuk, usulkanKriteria } from "./claude";
import { bacaFormulir } from "./formulir";

/** Mengunci key dengan akun Windows (safeStorage). Yang tersimpan di database hanya bentuk terkuncinya. */
export type Brankas = { kunci: (teks: string) => Promise<Buffer>; buka: (isi: Buffer) => Promise<string> };
/** `model` dicatat saat diminta, jadi mengganti pilihan tidak mengubah yang sudah disetujui harganya. */
type Tugas = { jenis: "nilai" | "draf" | "susulan"; id: string; model: Model };
type BarisCv = { nama: string; berkas: Uint8Array; versi: string; diunggah: string; teks: string | null; kontak: string | null; fakta: string };
type BarisLowongan = { id: string; sistem: string; papan: string; judul: string; lokasi: string; bentuk: string; isi: string; link: string };

const KUNCI = "kunci_claude";
const SAMARAN = "kunci_claude_samaran";
const PARALEL = 2;
const MODEL_AWAL: PilihanModel = { nilai: "claude-haiku-5-5", tulis: "claude-opus-5-6" };
/** Token keluar satu penilaian selama belum ada catatannya, termasuk yang dipakai berpikir. */
const KELUAR_AWAL = 1000;
/** Panjang CV selama belum dibaca. */
const HURUF_CV = 6000;
const sama = (a: Pick<Tugas, "jenis" | "id">) => (b: Tugas) => a.jenis === b.jenis && a.id === b.id;

export class Ai {
  private antre: Tugas[] = [];
  private jalan: Tugas[] = [];
  private gagal: StatusAi["gagal"] = [];
  private membaca?: Promise<{ teks: string }>;
  private klien?: Anthropic;
  private ditutup = false;
  sambungan = { diminta: [] as string[], rutin: null as StatusAi["sambungan"]["rutin"], terdaftar: false, berubah: 0, draf: {} as Record<string, number> };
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
      model: this.model(),
      terpakai: (this.db.prepare("SELECT total(biaya) n FROM pemakaian WHERE hari LIKE ?").get(`${hariIni().slice(0, 7)}%`) as { n: number }).n,
      membaca: !!this.membaca,
      cv: cv ? { nama: cv.nama, fakta: cv.fakta, diunggah: cv.diunggah, teks: cv.teks } : null,
      menilai: id("nilai"),
      menyusun: id("draf"),
      menyusul: id("susulan"),
      sambungan: { ...this.sambungan, ...this.statusSambungan(!!kunci) },
      gagal: this.gagal,
    };
  }

  private statusSambungan(adaKunci: boolean) {
    const aktif = !!setelan.baca(this.db, "mcp");
    const { diminta } = this.sambungan;
    return {
      aktif,
      utama: aktif && (!adaKunci || !!setelan.baca(this.db, "mcp_utama")),
      terakhir: setelan.baca(this.db, "mcp_terakhir"),
      usulan: aktif ? bacaUsulan(this.db) : null,
      diminta: diminta.length ? { jumlah: diminta.length, sisa: this.sisaDiminta().length } : null,
    };
  }

  /** Yang diminta lewat tombol, belum dinilai dengan CV sekarang, dan tidak disisihkan. */
  sisaDiminta() {
    const sudah = this.db.prepare("SELECT 1 FROM kecocokan WHERE id=?1 AND versi=?2 UNION SELECT 1 FROM lamaran WHERE id=?1 AND tahap='dilewati'");
    const versi = this.cv()?.versi ?? "";
    return this.sambungan.diminta.filter((id) => !sudah.get(id, versi));
  }

  private model(): PilihanModel {
    const baca = (untuk: keyof PilihanModel) => {
      const isi = setelan.baca(this.db, `model_${untuk}`);
      return isi && isi in MODEL ? (isi as Model) : MODEL_AWAL[untuk];
    };
    return { nilai: baca("nilai"), tulis: baca("tulis") };
  }

  pilihModel(pilihan: Partial<PilihanModel>) {
    for (const [untuk, model] of Object.entries(pilihan)) setelan.tulis(this.db, `model_${untuk}`, model);
    return this.kabari();
  }

  /** Klien beserta modelnya; tiap panggilan dicatat token dan biayanya. */
  private async pakai(jenis: Tugas["jenis"] | "cv" | "kriteria", model = this.model().tulis): Promise<Pemakai> {
    return {
      klien: await this.sambung(),
      model,
      catat: (t) => {
        const masuk = t.masuk + (t.cacheTulis ?? 0) + (t.cacheBaca ?? 0);
        this.db.prepare("INSERT INTO pemakaian VALUES(?,?,?,?,?,?)").run(hariIni(), jenis, model, masuk, t.keluar, biaya(model, t));
        if (!this.ditutup) this.kabari();
      },
    };
  }

  kabari() {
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
        const { teks, kontak } = await bacaCv(await this.pakai("cv"), cv.berkas);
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
      return await usulkanKriteria(await this.pakai("kriteria"), milik, permintaan, sekarang);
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

  /** Yang sudah dinilai dengan CV sekarang, atau sedang dinilai, dilewati. */
  private perluDinilai(daftar: string[], versi: string) {
    const cari = this.db.prepare("SELECT l.id, length(l.isi) huruf FROM lowongan l LEFT JOIN kecocokan k ON k.id=l.id AND k.versi=? WHERE l.id=? AND k.id IS NULL");
    return [...new Set(daftar)]
      .filter((id) => ![...this.antre, ...this.jalan].some(sama({ jenis: "nilai", id })))
      .flatMap((id) => (cari.get(versi, id) as { id: string; huruf: number | null } | undefined) ?? []);
  }

  nilai(daftar: string[]) {
    const { versi } = this.siap();
    const model = this.model().nilai;
    for (const { id } of this.perluDinilai(daftar, versi)) this.tambah({ jenis: "nilai", id, model });
    return this.kabari();
  }

  /** Perkiraan token sebelum menilai, tanpa memanggil Claude. Token keluar memakai rata-rata penilaian sebelumnya kalau sudah ada. */
  hitung(daftar: string[]): Taksiran {
    const cv = this.siap();
    const perlu = this.perluDinilai(daftar, cv.versi);
    const hurufCv = (cv.teks?.length ?? HURUF_CV) + cv.fakta.length;
    const rata = this.db.prepare("SELECT avg(keluar) n FROM (SELECT keluar FROM pemakaian WHERE jenis='nilai' AND model=? ORDER BY rowid DESC LIMIT 50)");
    const keluar = (model: Model) => Math.round(((rata.get(model) as { n: number | null }).n ?? KELUAR_AWAL) * perlu.length);
    return {
      jumlah: perlu.length,
      masuk: perlu.reduce((n, l) => n + taksirMasuk(hurufCv, l.huruf ?? 0), 0),
      keluar: Object.fromEntries(DAFTAR_MODEL.map((m) => [m, keluar(m)])) as Taksiran["keluar"],
    };
  }

  susun = (id: string) => this.tulis("draf", id);
  /** Draf follow up dari CV, lowongan, dan email terakhir dengan perusahaannya. */
  susul = (id: string) => this.tulis("susulan", id);

  private tulis(jenis: "draf" | "susulan", id: string) {
    this.siap();
    if (!this.db.prepare("SELECT 1 FROM lowongan WHERE id=?").get(id)) throw new Galat(404, "Lowongan tidak ditemukan");
    this.tambah({ jenis, id, model: this.model().tulis });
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
        .catch((error) => void this.gagal.push({ jenis: tugas.jenis, id: tugas.id, pesan: pesanGalat(error) }))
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

  private async kerjakan({ jenis, id, model }: Tugas) {
    const { teks } = await this.teksCv();
    const cv = this.cv();
    const l = this.db.prepare("SELECT * FROM lowongan WHERE id=?").get(id) as BarisLowongan | undefined;
    if (!cv || !l) return;
    const isi = { judul: l.judul, perusahaan: l.papan, lokasi: l.lokasi, bentuk: l.bentuk || null, isi: l.isi };
    const milik = { teks, fakta: cv.fakta };
    if (jenis === "susulan") {
      const h = await susul(await this.pakai(jenis, model), milik, isi, this.percakapan(id));
      // bisa saja berhenti dilacak selagi ditulis
      this.db.prepare("INSERT OR REPLACE INTO susulan SELECT ?1,?2,?3,?4 WHERE EXISTS(SELECT 1 FROM lamaran WHERE id=?1)").run(id, h.perihal, h.isi, randomUUID());
      return;
    }
    const [pakai, formulir] = await Promise.all([this.pakai(jenis, model), bacaFormulir(l)]);
    if (jenis === "nilai") {
      const h = await nilai(pakai, milik, isi, formulir);
      this.tulisNilai(id, cv.versi, h);
    } else {
      const h = await susun(pakai, milik, isi, formulir);
      this.tulisDraf(id, cv.versi, h, formulir);
    }
  }

  private tulisNilai(id: string, versi: string, h: ReturnType<typeof rapikanNilai>) {
    this.db.prepare("INSERT OR REPLACE INTO kecocokan VALUES(?,?,?,?,?,?)").run(id, versi, h.skor, h.ringkas, JSON.stringify(h.kuat), JSON.stringify(h.kurang));
  }

  private tulisDraf(id: string, versi: string, h: ReturnType<typeof rapikanDraf>, formulir: Pertanyaan[] | null) {
    this.db.prepare("INSERT OR REPLACE INTO draf VALUES(?,?,?,?,?)").run(id, versi, h.surat, JSON.stringify(h.jawaban), formulir ? 1 : 0);
  }

  // ---- dari aplikasi Claude (mcp/mcp.ts) ----

  private cocokkan(versi: string) {
    const cv = this.cv();
    if (!cv || cv.versi !== versi) throw new Galat(409, "CV-nya sudah berganti. Panggil baca_cv lagi.");
    return cv;
  }

  simpanBacaan(versi: string, teks: string, kontak: Kontak) {
    // yang sudah ada mungkin sudah dibetulkan pengguna
    if (this.cocokkan(versi).teks) throw new Galat(409, "Isi CV sudah tersimpan. Pengguna bisa mengubahnya di panel CV.");
    this.db.prepare("UPDATE cv SET teks=?, kontak=?").run(teks, JSON.stringify(kontak));
    this.gagal = this.gagal.filter((g) => g.jenis !== "cv");
    this.sambungan.berubah++;
  }

  /** Semua tersimpan, atau tidak sama sekali. */
  simpanNilai(versi: string, daftar: (z.infer<typeof nilaiSchema> & { id: string })[]) {
    this.cocokkan(versi);
    const ada = this.db.prepare("SELECT 1 FROM lowongan WHERE id=?");
    const asing = daftar.filter((n) => !ada.get(n.id)).map((n) => n.id);
    if (asing.length) throw new Galat(404, `Tidak ada yang disimpan. Lowongan tidak ditemukan: ${asing.join(", ")}`);
    transaksi(this.db, () => daftar.forEach((n) => this.tulisNilai(n.id, versi, rapikanNilai(n))));
    this.gagal = this.gagal.filter((g) => g.jenis !== "nilai" || !daftar.some((n) => n.id === g.id));
    if (!this.sisaDiminta().length) this.sambungan.diminta = [];
    this.sambungan.berubah++;
  }

  /** Hanya suratnya; jawaban formulir yang mungkin sudah disunting tidak disentuh. */
  simpanSurat(id: string, surat: string) {
    if (!this.db.prepare("UPDATE draf SET surat=? WHERE id=?").run(surat, id).changes) throw new Galat(404, "Belum ada draf untuk lowongan ini. Pakai simpan_draf.");
    this.catatDraf(id);
  }

  private catatDraf(id: string) {
    this.sambungan.berubah++;
    this.sambungan.draf = { ...this.sambungan.draf, [id]: this.sambungan.berubah };
  }

  simpanDraf(versi: string, id: string, isi: z.infer<typeof drafSchema>, formulir: Pertanyaan[] | null, ganti: boolean) {
    this.cocokkan(versi);
    if (this.draf(id) && !ganti) throw new Galat(409, "Sudah ada draf, mungkin sudah disunting pengguna. Tanyakan dulu, lalu simpan lagi dengan ganti: true.");
    const h = rapikanDraf(isi, formulir);
    this.tulisDraf(id, versi, h, formulir);
    this.gagal = this.gagal.filter((g) => g.jenis !== "draf" || g.id !== id);
    this.catatDraf(id);
    return h.jawaban;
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
