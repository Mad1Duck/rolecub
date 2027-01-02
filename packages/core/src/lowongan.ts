import type { Kecocokan } from "./ai";
import type { Kabar } from "./gmail";
import type { Lamaran } from "./lamaran";

/** Hasil saringan radar.py. "cocok" = wilayahnya disebut, "cek" = hanya tertulis Remote. */
export const STATUS = ["cocok", "cek"] as const;
export type Status = (typeof STATUS)[number];
export const NAMA_STATUS: Record<Status, string> = { cocok: "Cocok", cek: "Perlu dicek" };

export const BENTUK = ["full-time", "part-time", "kontrak", "magang"] as const;
export type Bentuk = (typeof BENTUK)[number];
/** Yang lebih lama dari ini tidak disimpan server, dalam hari. */
export const UMUR_MAKS = 60;

export type Lowongan = {
  id: string;
  /** Sistem rekrutmen asalnya, lihat papan.ts. */
  sistem: string;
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
  /** Hanya di aplikasi desktop yang tersambung ke Gmail. */
  kabar?: Kabar | null;
};
export type DetailLowongan = Lowongan & { isi: string; pertama: string; terakhir: string };

export type SumberDiambil = { sistem: string; keadaan: "menunggu" | "jalan" | "selesai" | "gagal"; /** Yang dibaca, sebelum disaring. */ lowongan: number; /** Hanya untuk halaman karier perusahaan. */ perusahaan?: number };
/** Apa saja yang diambil. `terbaru` = halaman karier perusahaan yang baru saja dibaca. */
export type RincianRadar = { sumber: SumberDiambil[]; perusahaan: { selesai: number; total: number }; terbaru: { sistem: string; papan: string; lowongan: number }[] };
export type StatusRadar = {
  berjalan: boolean;
  /** Kalimat kemajuan selama berjalan. */
  kemajuan: string;
  /** Berubah tiap ada hasil baru di database selama berjalan. */
  tersimpan: number;
  /** Waktu (ISO) kemajuan terakhir selama berjalan. Kalau sudah lama, pengambilannya macet. */
  kabar?: string | null;
  /** Dari pengambilan yang berjalan, atau yang terakhir. */
  rincian?: RincianRadar | null;
  /** Pesan kegagalan terakhir, kalau belum ada yang sukses sesudahnya. */
  gagal: string | null;
  /** Waktu (ISO) percobaan ulang, jadwal berikutnya, dan pengambilan sukses terakhir. */
  cobaLagi: string | null;
  berikutnya: string | null;
  selesai: string | null;
  /** Hanya di aplikasi desktop dengan akun: yang berjalan adalah penyamaan dengan server, bukan pengambilan. */
  sinkron?: boolean;
  /** Bersama `sinkron`: keadaan pengambilan di server. */
  server?: StatusRadar | null;
};
/** Satu langkah paling lama beberapa menit, termasuk mencoba ulang. */
export const MACET = 15 * 60_000;

/** Tanggal hari ini di WIB, YYYY-MM-DD. */
export const hariIni = (sekarang = new Date()) => new Date(sekarang.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

export const umurHari = (posting: string, hari = hariIni()) => Math.max(0, Math.round((Date.parse(hari) - Date.parse(posting)) / 86_400_000));

/** Link berasal dari data luar dan dipasang di href, jadi hanya http(s). */
export const linkAman = (link: string) => /^https?:\/\//i.test(link);
