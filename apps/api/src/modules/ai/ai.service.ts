import type { Draf, StatusAi } from "@loker/core";
import { type Job, Queue, Worker } from "bullmq";
import { and, eq, inArray } from "drizzle-orm";
import { channels, HttpException, Injectable, type OnDestroy, type OnInit, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { env } from "@app/env";
import { cv, draf, kecocokan, lowongan } from "@app/infra/database/schema";
import { Logger } from "@app/infra/logger";
import { nilai, pesanGalat, susun } from "./claude";
import { bacaFormulir } from "./formulir";

export const SALURAN_AI = "ai";
type Jenis = "nilai" | "draf";

/** CV, penilaian kecocokan, dan bahan lamaran. Panggilan ke Claude diantrekan, jadi tetap jalan walau halamannya ditutup. */
@Injectable([DB, Logger])
@Singleton()
export class AiService implements OnInit, OnDestroy {
  private readonly antrean: Queue<{ id: string }, void, Jenis>;
  private pekerja?: Worker<{ id: string }, void, Jenis>;
  private tutup = false;

  constructor(private db: Db, private logger: Logger) {
    this.antrean = new Queue(`ai-${env.AI_RUANG}`, {
      connection: { url: env.REDIS_URL, enableOfflineQueue: false },
      // tidak diulang sendiri, karena tiap panggilan berbayar (SDK sudah mengulang gangguan sesaat)
      defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 86_400 } },
    });
    this.antrean.on("error", (error) => this.logger.error({ error: String(error) }, "antrean ai"));
  }

  onInit() {
    if (!env.ANTHROPIC_API_KEY) return;
    this.pekerja = new Worker(this.antrean.name, (job) => this.kerjakan(job), { connection: { url: env.REDIS_URL, maxRetriesPerRequest: null }, concurrency: 2 });
    this.pekerja.on("error", (error) => this.logger.error({ error: String(error) }, "pekerja ai"));
    this.pekerja.on("completed", () => void this.siarkan());
    this.pekerja.on("failed", (_job, error) => {
      this.logger.error({ error: error.message }, "pekerjaan ai gagal");
      void this.siarkan();
    });
  }

  async onDestroy() {
    this.tutup = true;
    // panggilan yang masih berjalan tidak ditunggu; job-nya diambil lagi saat menyala
    await this.pekerja?.close(true);
    await this.antrean.close();
  }

  async status(): Promise<StatusAi> {
    const [[baris], jalan, gagal] = await Promise.all([
      this.db.select({ nama: cv.nama, fakta: cv.fakta, diunggah: cv.diunggah }).from(cv).where(eq(cv.ruang, env.AI_RUANG)),
      this.antrean.getJobs(["active", "waiting", "prioritized"]),
      this.antrean.getFailed(),
    ]);
    const id = (jenis: Jenis) => jalan.filter((job) => job?.name === jenis).map((job) => job.data.id);
    return {
      siap: !!env.ANTHROPIC_API_KEY,
      cv: baris ? { ...baris, diunggah: baris.diunggah.toISOString() } : null,
      menilai: id("nilai"),
      menyusun: id("draf"),
      gagal: gagal.filter(Boolean).map((job) => ({ jenis: job.name, id: job.data.id, pesan: job.failedReason })),
    };
  }

  async simpanCv({ nama, berkas }: { nama: string; berkas: string }) {
    const isi = { nama, berkas, versi: new Bun.CryptoHasher("sha256").update(berkas).digest("hex").slice(0, 16), diunggah: new Date() };
    await this.db.insert(cv).values({ ruang: env.AI_RUANG, ...isi }).onConflictDoUpdate({ target: cv.ruang, set: isi });
    return this.kabari();
  }

  async simpanFakta(fakta: string) {
    if (!(await this.db.update(cv).set({ fakta }).where(eq(cv.ruang, env.AI_RUANG)).returning({ ruang: cv.ruang })).length) throw HttpException.notFound("Belum ada CV");
    return this.kabari();
  }

  async hapusCv() {
    await this.db.delete(cv).where(eq(cv.ruang, env.AI_RUANG));
    return this.kabari();
  }

  /** Antrekan penilaian. Yang sudah dinilai dengan CV sekarang dilewati. */
  async nilai(daftar: string[]) {
    const { versi } = await this.siap();
    const [ada, sudah] = await Promise.all([
      this.db.select({ id: lowongan.id }).from(lowongan).where(inArray(lowongan.id, daftar)),
      this.db.select({ id: kecocokan.lowonganId }).from(kecocokan).where(and(inArray(kecocokan.lowonganId, daftar), eq(kecocokan.versi, versi))),
    ]);
    const selesai = new Set(sudah.map((s) => s.id));
    await Promise.all(ada.filter(({ id }) => !selesai.has(id)).map(({ id }) => this.antrekan("nilai", id)));
    return this.kabari();
  }

  async mintaDraf(id: string) {
    await this.siap();
    if (!(await this.db.$count(lowongan, eq(lowongan.id, id)))) throw HttpException.notFound("Lowongan tidak ditemukan");
    await this.antrekan("draf", id);
    return this.kabari();
  }

  async draf(id: string): Promise<Draf | null> {
    const [[baris], milik] = await Promise.all([this.db.select().from(draf).where(eq(draf.lowonganId, id)), this.cv()]);
    return baris ? { surat: baris.surat, jawaban: baris.jawaban, formulir: baris.formulir, usang: baris.versi !== milik?.versi } : null;
  }

  /** Simpan suntingan pengguna. Pertanyaannya sendiri tidak bisa diubah dari sini. */
  async ubahDraf(id: string, { surat, isi }: { surat: string; isi: string[] }) {
    await this.db.transaction(async (tx) => {
      const [lama] = await tx.select().from(draf).where(eq(draf.lowonganId, id)).for("update");
      if (!lama) throw HttpException.notFound("Belum ada draf");
      if (lama.jawaban.length !== isi.length) throw HttpException.conflict("Drafnya sudah disusun ulang. Muat ulang halaman.");
      await tx.update(draf).set({ surat, jawaban: lama.jawaban.map((j, i) => ({ ...j, isi: isi[i]! })) }).where(eq(draf.lowonganId, id));
    });
  }

  private async cv() {
    return (await this.db.select().from(cv).where(eq(cv.ruang, env.AI_RUANG)))[0];
  }

  private async siap() {
    if (!env.ANTHROPIC_API_KEY) throw HttpException.serviceUnavailable("API key Claude belum dipasang");
    const milik = await this.cv();
    if (!milik) throw HttpException.conflict("Unggah CV dulu");
    return milik;
  }

  /** Satu job per lowongan: klik ganda tidak membayar dua kali. Yang pernah gagal diganti. */
  private async antrekan(jenis: Jenis, id: string) {
    const jobId = `${jenis}-${id}`;
    const lama = await this.antrean.getJob(jobId);
    if (await lama?.isFailed()) await lama!.remove();
    await this.antrean.add(jenis, { id }, { jobId, priority: jenis === "draf" ? 1 : 2 });
  }

  private async kerjakan(job: Job<{ id: string }, void, Jenis>) {
    const [[baris], milik] = await Promise.all([this.db.select().from(lowongan).where(eq(lowongan.id, job.data.id)), this.cv()]);
    // CV atau lowongannya dihapus selagi mengantre
    if (!baris || !milik) return;
    try {
      const formulir = await bacaFormulir(baris);
      const kunci = { lowonganId: baris.id, versi: milik.versi };
      const ringkas = { judul: baris.judul, perusahaan: baris.perusahaan, lokasi: baris.lokasi, bentuk: baris.bentuk, isi: baris.isi };
      if (job.name === "nilai") {
        const hasil = { ...kunci, ...(await nilai(milik, ringkas, formulir)) };
        await this.db.insert(kecocokan).values(hasil).onConflictDoUpdate({ target: kecocokan.lowonganId, set: hasil });
      } else {
        const hasil = { ...kunci, ...(await susun(milik, ringkas, formulir)), formulir: !!formulir };
        await this.db.insert(draf).values(hasil).onConflictDoUpdate({ target: draf.lowonganId, set: hasil });
      }
    } catch (error) {
      this.logger.error({ error: String(error) }, "panggilan claude gagal");
      throw new Error(pesanGalat(error));
    }
  }

  private async kabari() {
    await this.siarkan();
    return this.status();
  }

  private async siarkan() {
    if (this.tutup) return;
    await this.status()
      .then((status) => channels.publish(`${SALURAN_AI}-${env.AI_RUANG}`, "status", status))
      .catch((error) => this.logger.error({ error: String(error) }, "siaran ai gagal"));
  }
}
