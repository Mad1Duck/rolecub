import type { RincianRadar, StatusRadar } from "@rolecub/core";
import { type Job, Queue } from "bullmq";
import { channels, HttpException, Injectable, type OnDestroy, Singleton } from "hono-forge";
import { env } from "@app/env";
import { Logger } from "@app/infra/logger";

export const SALURAN_RADAR = "radar";
export const JAM = 3_600_000;
export const OPSI_JOB = { attempts: 3, backoff: { type: "fixed", delay: JAM }, removeOnComplete: 20, removeOnFail: 20 };

/** Kemajuan yang disimpan di job. `tersimpan` naik tiap ada hasil baru di database. */
export type Kemajuan = { teks: string; tersimpan: number; pada?: number; rincian?: RincianRadar };

const iso = (waktu?: number | null) => (waktu ? new Date(waktu).toISOString() : null);

/** Antrean BullMQ untuk pengambilan lowongan. Yang mengerjakannya proses lain: radar.pekerja.ts. */
@Injectable([Logger])
@Singleton()
export class RadarService implements OnDestroy {
  readonly antrean: Queue;
  private tutup = false;

  constructor(private logger: Logger) {
    // tanpa antrean offline: kalau Redis mati, permintaan langsung gagal, bukan menggantung
    this.antrean = new Queue(env.RADAR_ANTREAN, { connection: { url: env.REDIS_URL, enableOfflineQueue: false }, defaultJobOptions: OPSI_JOB });
    this.antrean.on("error", (error) => this.logger.error({ error: String(error) }, "antrean radar"));
  }

  async onDestroy() {
    this.tutup = true;
    await this.antrean.close();
  }

  async status(): Promise<StatusRadar> {
    const q = this.antrean;
    const [[aktif], menunggu, tertunda, [selesai], [gagal], [jadwal]] = await Promise.all([q.getActive(0, 0), q.getWaitingCount(), q.getDelayed(), q.getCompleted(0, 0), q.getFailed(0, 0), q.getJobSchedulers(0, 0)]);
    const ulang = tertunda.find((job) => job.attemptsMade > 0);
    const berjalan = !!aktif || menunggu > 0;
    const terakhirGagal = ulang ?? (gagal && (gagal.finishedOn ?? 0) > (selesai?.finishedOn ?? 0) ? gagal : undefined);
    const kemajuan = aktif?.progress as Partial<Kemajuan> | undefined;
    return {
      berjalan,
      // job tetap tercatat aktif sebentar walau pekerjanya sudah mati
      kemajuan: !berjalan ? "" : !(await q.getWorkersCount()) ? "Menunggu pekerja menyala" : aktif ? (kemajuan?.teks ?? "Menyiapkan") : "Menunggu giliran",
      kabar: aktif ? iso(Math.max(kemajuan?.pada ?? 0, aktif.processedOn ?? 0)) : null,
      tersimpan: kemajuan?.tersimpan ?? 0,
      rincian: ((aktif ?? ulang ?? selesai)?.progress as Partial<Kemajuan> | undefined)?.rincian ?? null,
      gagal: berjalan ? null : (terakhirGagal?.failedReason ?? null),
      cobaLagi: ulang ? iso(await this.waktunya(ulang)) : null,
      berikutnya: iso(jadwal?.next),
      selesai: iso(selesai?.finishedOn),
    };
  }

  /** BullMQ menyimpan waktu job tertunda sebagai skor: milidetik × 4096. */
  private async waktunya(job: Job) {
    const skor = await (await this.antrean.client).zscore(this.antrean.toKey("delayed"), job.id!);
    return skor ? Math.floor(Number(skor) / 0x1000) : null;
  }

  /** Masukkan ke antrean, atau majukan percobaan ulang yang sedang menunggu. */
  async mulai() {
    if ((await this.status()).berjalan) throw HttpException.conflict("Pengambilan sedang berjalan");
    const ulang = (await this.antrean.getDelayed()).find((job) => job.attemptsMade > 0);
    if (ulang) await ulang.promote();
    else await this.tambah();
    await this.siarkan();
    return this.status();
  }

  /** Dua klik bersamaan tetap menjadi satu job. */
  tambah = () => this.antrean.add("ambil", {}, { deduplication: { id: "ambil" } });

  async siarkan() {
    if (this.tutup) return;
    await this.status()
      .then((status) => channels.publish(SALURAN_RADAR, "status", status))
      .catch((error) => this.logger.error({ error: String(error) }, "siaran radar gagal"));
  }
}
