import type { Kecocokan } from "./ai";
import type { Lamaran, Tahap } from "./lamaran";

/** Hasil saringan radar.py. "cocok" = wilayahnya disebut, "cek" = hanya tertulis Remote. */
export const STATUS = ["cocok", "cek"] as const;
export type Status = (typeof STATUS)[number];
export const NAMA_STATUS: Record<Status, string> = { cocok: "Cocok", cek: "Perlu dicek" };

export type Lowongan = {
  id: string;
  perusahaan: string;
  judul: string;
  lokasi: string;
  bentuk: string | null;
  posting: string;
  tenggat: string | null;
  link: string;
  /** Kosong = tidak lagi ada di hasil saringan terakhir. */
  hasil: { pencarian: string; status: Status }[];
  lamaran: Lamaran | null;
  kecocokan: Kecocokan | null;
};
export type DetailLowongan = Lowongan & { isi: string; pertama: string; terakhir: string };

export type Ringkasan = {
  /** Tanggal pengambilan terakhir; null = belum pernah impor. */
  terakhir: string | null;
  /** Masih memakai data contoh dari `bun run seed`. */
  contoh: boolean;
  cocok: number;
  cek: number;
  terkirim: number;
  pencarian: string[];
  tahap: Partial<Record<Tahap, number>>;
};

export type StatusRadar = {
  berjalan: boolean;
  /** Kalimat kemajuan selama berjalan. */
  kemajuan: string;
  /** Berubah tiap ada hasil baru di database selama berjalan. */
  tersimpan: number;
  /** Pesan kegagalan terakhir, kalau belum ada yang sukses sesudahnya. */
  gagal: string | null;
  /** Waktu (ISO) percobaan ulang, jadwal berikutnya, dan pengambilan sukses terakhir. */
  cobaLagi: string | null;
  berikutnya: string | null;
  selesai: string | null;
};

/** Tanggal hari ini di WIB, YYYY-MM-DD. */
export const hariIni = (sekarang = new Date()) => new Date(sekarang.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

export const umurHari = (posting: string, hari = hariIni()) => Math.max(0, Math.round((Date.parse(hari) - Date.parse(posting)) / 86_400_000));

/** Link berasal dari data luar dan dipasang di href, jadi hanya http(s). */
export const linkAman = (link: string) => /^https?:\/\//i.test(link);
