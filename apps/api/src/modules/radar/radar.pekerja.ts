import { hariIni } from "@rolecub/core";
import { DelayedError, type Job, Worker } from "bullmq";
import { desc } from "drizzle-orm";
import { Injectable, type OnDestroy, type OnInit, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { env } from "@app/env";
import { impor, sumber } from "@app/infra/database/schema";
import { Logger } from "@app/infra/logger";
import { keluaranSchema, selesaikan, simpanLowongan } from "@app/infra/radar";
import { JAM, type Kemajuan, OPSI_JOB, RadarService } from "./radar.service";

const JADWAL = "harian";
/** Pengaman kalau programnya macet. */
const BATAS = 4 * JAM;

/** Mengerjakan antrean: menjalankan radar.py dan menyimpan hasilnya sedikit demi sedikit. Hanya dipakai src/pekerja.ts. */
@Injectable([DB, Logger, RadarService])
@Singleton()
export class RadarPekerja implements OnInit, OnDestroy {
  private pekerja?: Worker;
  private proses?: Bun.Subprocess;
  private tutup = false;

  constructor(private db: Db, private logger: Logger, private radar: RadarService) {}

  async onInit() {
    const { antrean } = this.radar;
    await antrean.waitUntilReady();
    // walau ada dua pekerja (Docker dan dev), tetap satu pengambilan pada satu waktu
    await antrean.setGlobalConcurrency(1);
    if (env.RADAR_OTOMATIS) {
      // memasang ulang memajukan jadwalnya, jadi yang tiba selagi pekerja mati harus dilihat sebelumnya
      const [lama] = await antrean.getJobSchedulers(0, 0);
      const terlewat = !!lama?.next && lama.next <= Date.now();
      await antrean.upsertJobScheduler(JADWAL, { pattern: env.RADAR_JADWAL, tz: "Asia/Jakarta" }, { name: "jadwal", opts: OPSI_JOB });
      // jadwal yang terlewat selagi laptop mati dikejar sekarang, kecuali memang sudah ada yang berjalan atau menunggu diulang
      const [akhir] = await this.db.select({ pada: impor.dibuat }).from(impor).orderBy(desc(impor.dibuat)).limit(1);
      const { berjalan, cobaLagi } = await this.radar.status();
      if (!berjalan && !cobaLagi && (terlewat || !akhir || Date.now() - akhir.pada.getTime() >= 24 * JAM)) await this.radar.tambah();
    } else await antrean.removeJobScheduler(JADWAL);

    // pekerja yang mati mendadak membuat job-nya diambil lagi, bukan dianggap gagal
    this.pekerja = new Worker(env.RADAR_ANTREAN, (job, token) => this.kerjakan(job, token), { connection: { url: env.REDIS_URL, maxRetriesPerRequest: null }, maxStalledCount: 10 });
    this.pekerja.on("error", (error) => this.logger.error({ error: String(error) }, "pekerja radar"));
    this.pekerja.on("ready", () => void this.radar.siarkan());
    this.pekerja.on("active", () => void this.radar.siarkan());
    this.pekerja.on("completed", () => void this.radar.siarkan());
    this.pekerja.on("failed", (_job, error) => {
      this.logger.error({ error: error.message }, "pengambilan gagal");
      void this.radar.siarkan();
    });
  }

  async onDestroy() {
    this.tutup = true;
    this.proses?.kill();
    await this.pekerja?.close();
  }

  private async kerjakan(job: Job<{ hari?: string }>, token?: string) {
    try {
      // tanggalnya dikunci, supaya pengambilan yang dilanjutkan lewat tengah malam tidak mengulang dari awal.
      // Yang tertinggal lebih dari sehari dimulai baru: datanya sudah lama.
      const kemarin = hariIni(new Date(Date.now() - 24 * JAM));
      if (!job.data.hari || job.data.hari < kemarin) await job.updateData({ ...job.data, hari: hariIni() });
      const hari = await this.jalankan(job, job.data.hari!);
      await selesaikan(this.db, hari);
      this.logger.info({ hari }, "pengambilan selesai");
      return { hari };
    } catch (error) {
      if (!this.tutup) throw error;
      // pekerja dimatikan: dilanjutkan begitu menyala, tanpa mengurangi jatah percobaan
      await job.moveToDelayed(Date.now() + 1000, token);
      throw new DelayedError();
    }
  }

  private async jalankan(job: Job, hari: string): Promise<string> {
    const kemajuan: Kemajuan = { teks: "Menyiapkan", tersimpan: (job.progress as Partial<Kemajuan>)?.tersimpan ?? 0 };
    const tambahan = await this.db.select({ sistem: sumber.sistem, papan: sumber.papan }).from(sumber);
    const proses = Bun.spawn([env.PYTHON, "-X", "utf8", "radar.py", "--json", "--tambahan", JSON.stringify(tambahan.map((t) => [t.sistem, t.papan])), "--hari", hari], { cwd: env.RADAR_DIR, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: BATAS, windowsHide: true });
    this.proses = proses;
    const salah = new Response(proses.stderr).text();
    let selesai: string | undefined;

    const terima = async (baris: string) => {
      const isi = keluaranSchema.parse(JSON.parse(baris));
      if ("selesai" in isi) selesai = isi.selesai.hari;
      else if ("akhir" in isi) await simpanLowongan(this.db, isi.akhir);
      else {
        if ("hasil" in isi) {
          await simpanLowongan(this.db, isi.hasil);
          kemajuan.tersimpan += isi.hasil.length;
        } else {
          kemajuan.teks = isi.kemajuan;
          kemajuan.rincian = isi.rincian;
        }
        await job.updateProgress({ ...kemajuan, pada: Date.now() });
        await this.radar.siarkan();
      }
    };
    try {
      let sisa = "";
      for await (const potongan of proses.stdout.pipeThrough(new TextDecoderStream())) {
        const baris = (sisa + potongan).split("\n");
        sisa = baris.pop()!;
        for (const b of baris) if (b.trim() && !this.tutup) await terima(b);
      }
    } catch (error) {
      proses.kill();
      throw error;
    }
    const kode = await proses.exited;
    const catatan = (await salah).trim();
    if (kode !== 0 || !selesai) throw new Error(catatan.split("\n").at(-1)?.slice(0, 300) || `radar.py berhenti dengan kode ${kode}`);
    if (catatan) this.logger.info({ catatan: catatan.slice(0, 2000) }, "sebagian daftar perusahaan belum terambil");
    return selesai;
  }
}
