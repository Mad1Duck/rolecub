/** Data akun di laptop ini disamakan dengan server: lamaran dikirim, lalu kriteria dan lowongan diambil. Tanpa internet, data terakhir tetap bisa dipakai. */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import type { IsiLowongan, Kriteria, Lamaran, LowonganServer, StatusRadar } from "@rolecub/core";
import { linkAman } from "@rolecub/core";
import { GalatServer, type Minta } from "./akun";
import { bukaDb, type Db, setelan, transaksi } from "./db";
import { Galat } from "./galat";
import { bacaKriteria, tulisKriteria } from "./radar/kriteria";
import type { Sesudah, Sumber } from "./radar/radar";

const JEDA = 30 * 60_000;
/** Selama tersambung, server memberi tahu kalau ada lowongan baru. Sisanya hanya perubahan dari browser. */
const JEDA_LANGSUNG = 2 * 3_600_000;
/** Diacak, supaya semua aplikasi tidak mengunduh bersamaan begitu pengambilan selesai. */
const SEBAR = 30_000;
const SEKALI = 100;
const KIRIM_KRITERIA = "kirim_kriteria";
type Antre = { id: string; n: string };

export class Sinkron implements Sumber {
  private antre: Promise<void> = Promise.resolve();
  private menarik = false;
  private ditutup = false;
  private gagal: string | null = null;
  private tersimpan = 0;
  private server?: StatusRadar;
  private tunda?: NodeJS.Timeout;
  /** Lowongannya tidak dikenal server, jadi lamarannya hanya ada di laptop ini. Dicoba lagi sesudah aplikasi dibuka ulang. */
  private tertahan = new Set<string>();

  constructor(private db: Db, private minta: Minta, private siarkan: (status: StatusRadar) => void, private kini = Date.now, private tersambung = () => false, private sebar = SEBAR, private sesudah: Sesudah = () => {}) {}

  status = (): StatusRadar => ({
    sinkron: true,
    berjalan: this.menarik,
    kemajuan: "",
    tersimpan: this.tersimpan,
    gagal: this.menarik ? null : this.gagal,
    cobaLagi: null,
    berikutnya: this.server?.berikutnya ?? null,
    selesai: this.server?.selesai ?? setelan.baca(this.db, "sinkron_selesai"),
    server: this.server ?? null,
  });

  /** Keadaan terbaru dari server. Pengambilan yang selesai langsung ditarik. */
  dariServer(server: StatusRadar) {
    if (this.ditutup) return;
    this.server = server;
    this.kabari();
    if (!server.selesai || server.selesai === setelan.baca(this.db, "sinkron_selesai") || this.tunda) return;
    this.tunda = setTimeout(() => {
      this.tunda = undefined;
      if (!this.ditutup && !this.menarik && this.server?.selesai !== setelan.baca(this.db, "sinkron_selesai")) this.mulai();
    }, Math.random() * this.sebar);
  }

  private kabari = () => this.ditutup || this.siarkan(this.status());
  private belumTerkirim = () => (this.db.prepare("SELECT id, n FROM kirim").all() as Antre[]).filter((a) => !this.tertahan.has(a.n));

  periksa() {
    if (this.menarik) return;
    if (this.gagal || this.belumTerkirim().length || this.kini() - Number(setelan.baca(this.db, "sinkron_terakhir")) >= (this.tersambung() ? JEDA_LANGSUNG : JEDA)) this.mulai();
  }

  mulai() {
    if (this.menarik) throw new Galat(409, "Sedang menyamakan dengan server");
    void this.jalankan(true).catch(() => {});
    return this.status();
  }

  lamaranBerubah(id: string) {
    this.db.prepare("INSERT OR REPLACE INTO kirim VALUES(?,?)").run(id, randomUUID());
    void this.jalankan(false).catch(() => {});
  }

  /** Harus tersambung, karena server yang menentukan lowongannya. */
  async simpanKriteria(kriteria: Kriteria) {
    await this.minta("PUT", "/kriteria", kriteria);
    setelan.tulis(this.db, KIRIM_KRITERIA, null);
    tulisKriteria(this.db, kriteria);
    await this.jalankan(true);
    if (!this.ditutup) this.sesudah("kriteria");
  }

  tutup() {
    this.ditutup = true;
    clearTimeout(this.tunda);
  }

  /** Satu per satu, supaya yang ditarik tidak menimpa yang sedang dikirim. */
  private jalankan(tarik: boolean): Promise<void> {
    if (tarik) this.menarik = true;
    const kerja = this.antre.then(async () => {
      if (this.ditutup) return;
      try {
        await this.dorong();
        if (tarik) await this.tarik();
        this.gagal = null;
      } catch (error) {
        if (this.ditutup) return;
        if (!(error instanceof GalatServer)) console.error(error);
        this.gagal = error instanceof GalatServer ? error.message : "Data dari server tidak bisa disimpan";
        throw error;
      } finally {
        if (tarik) this.menarik = false;
        this.kabari();
      }
    });
    this.antre = kerja.catch(() => {});
    if (tarik) this.kabari();
    return kerja;
  }

  private async dorong() {
    if (setelan.baca(this.db, KIRIM_KRITERIA)) {
      // kriteria yang sudah ada di akun ini lebih diutamakan daripada bawaan laptop
      const lokal = bacaKriteria(this.db);
      if (lokal && !(await this.minta<{ kriteria: Kriteria | null }>("GET", "/kriteria")).kriteria) await this.minta("PUT", "/kriteria", lokal);
      if (this.ditutup) return;
      setelan.tulis(this.db, KIRIM_KRITERIA, null);
    }
    for (const { id, n } of this.belumTerkirim()) {
      const l = this.db.prepare("SELECT tahap, catatan, dilamar_pada dilamarPada FROM lamaran WHERE id=?").get(id) as Lamaran | undefined;
      try {
        await (l ? this.minta("PUT", `/lamaran/${id}`, l) : this.minta("DELETE", `/lamaran/${id}`));
      } catch (error) {
        if (!(error instanceof GalatServer && error.kode === 404)) throw error;
        this.tertahan.add(n);
        continue;
      }
      if (this.ditutup) return;
      // berubah lagi selagi dikirim: tetap di antrean
      this.db.prepare("DELETE FROM kirim WHERE id=? AND n=?").run(id, n);
    }
  }

  private async tarik() {
    const [{ kriteria }, server, daftar] = await Promise.all([this.minta<{ kriteria: Kriteria | null }>("GET", "/kriteria"), this.minta<StatusRadar>("GET", "/radar"), this.minta<LowonganServer[]>("GET", "/lowongan")]);
    if (this.ditutup) return;
    const punya = this.db.prepare("SELECT isi FROM lowongan WHERE id=?");
    const perlu = daftar.filter((b) => {
      const ada = punya.get(b.id) as { isi: string } | undefined;
      return !ada || createHash("md5").update(ada.isi).digest("hex") !== b.sidik;
    });
    const isi = new Map<string, string>();
    for (let i = 0; i < perlu.length; i += SEKALI) for (const b of await this.minta<IsiLowongan[]>("POST", "/lowongan/isi", { id: perlu.slice(i, i + SEKALI).map((x) => x.id) })) isi.set(b.id, b.isi);
    if (this.ditutup) return;

    const pengambilanBaru = !!server.selesai && server.selesai !== setelan.baca(this.db, "sinkron_selesai");
    transaksi(this.db, () => {
      tulisKriteria(this.db, kriteria);
      const masuk = this.db.prepare(`INSERT INTO lowongan(id,link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir) VALUES(?1,?2,?3,?4,?5,?6,1,?7,?8,?9,coalesce(?10,''),?11,?12)
        ON CONFLICT(id) DO UPDATE SET sistem=?3,papan=?4,judul=?5,lokasi=?6,remote=1,bentuk=?7,posting=?8,tenggat=?9,isi=coalesce(?10,isi),pertama=?11,terakhir=?12`);
      const hasil = this.db.prepare("INSERT INTO hasil VALUES(?,?,?)");
      const lamaran = this.db.prepare("INSERT INTO lamaran SELECT ?1,?2,?3,?4 WHERE NOT EXISTS(SELECT 1 FROM kirim WHERE id=?1)");
      this.db.exec("DELETE FROM hasil; DELETE FROM lamaran WHERE id NOT IN (SELECT id FROM kirim)");
      for (const b of daftar) {
        if (!linkAman(b.link)) continue;
        masuk.run(b.id, b.link, b.sistem, b.perusahaan, b.judul, b.lokasi, b.bentuk ?? "", b.posting, b.tenggat ?? "", isi.get(b.id) ?? null, b.pertama, b.terakhir);
        for (const h of b.hasil) hasil.run(b.id, h.pencarian, h.status);
        if (b.lamaran) lamaran.run(b.id, b.lamaran.tahap, b.lamaran.catatan, b.lamaran.dilamarPada);
      }
      buangSisa(this.db);
      setelan.tulis(this.db, "sinkron_terakhir", String(this.kini()));
      setelan.tulis(this.db, "sinkron_selesai", server.selesai);
    });
    this.server = server;
    this.tersimpan++;
    if (pengambilanBaru) this.sesudah("pengambilan");
  }
}

/** Lowongan yang tidak lagi ditampilkan; yang sudah dinilai atau punya draf disimpan, karena dibayar. */
const buangSisa = (db: Db) => db.exec("DELETE FROM lowongan WHERE id NOT IN (SELECT id FROM hasil UNION SELECT id FROM lamaran UNION SELECT id FROM kirim UNION SELECT id FROM kecocokan UNION SELECT id FROM draf)");

/** Data yang dipakai tanpa akun dibawa ke akun pertama: CV, API key, penilaian, draf, kriteria, dan lamaran. Aslinya tidak diubah. */
export function bawaData(asal: Db, berkas: string) {
  // baru dianggap ada sesudah utuh, supaya yang terputus di tengah jalan diulang dari awal
  const sementara = `${berkas}.baru`;
  for (const akhiran of ["", "-wal", "-shm"]) fs.rmSync(sementara + akhiran, { force: true });
  asal.prepare("VACUUM INTO ?").run(sementara);
  const db = bukaDb(sementara);
  transaksi(db, () => {
    db.exec("DELETE FROM papan; DELETE FROM setelan WHERE kunci LIKE 'radar\\_%' ESCAPE '\\'");
    db.prepare("INSERT OR REPLACE INTO kirim SELECT id, ? || id FROM lamaran").run(randomUUID());
    if (bacaKriteria(db)) setelan.tulis(db, KIRIM_KRITERIA, "ya");
    buangSisa(db);
  });
  db.close();
  fs.renameSync(sementara, berkas);
}
