import { hariIni, type Lowongan, umurHari } from "./lowongan";

/** Lama menunggu balasan sebelum disarankan follow up. */
export const HARI_FOLLOW_UP = 7;

export const JENIS_EMAIL = ["konfirmasi", "interview", "diterima", "ditolak", "lain"] as const;
export type JenisEmail = (typeof JENIS_EMAIL)[number];
/** Isi email yang mengubah tahap lamaran. */
export type TahapEmail = "interview" | "diterima" | "ditolak";

/** Ringkasan email satu lamaran untuk daftar. */
export type Kabar = {
  /** Waktu (ISO) email terakhir selain konfirmasi otomatis, dari kedua arah. */
  terakhir: string | null;
  /** Waktu (ISO) Gmail terakhir diperiksa. */
  diperiksa: string;
  /** Tahap menurut email terbaru yang belum ditanggapi pengguna. */
  usul: TahapEmail | null;
};

export type Email = {
  id: string;
  waktu: string;
  masuk: boolean;
  dari: string;
  perihal: string;
  cuplikan: string;
  /** Teks tanpa kutipan email sebelumnya. */
  isi: string;
  /** Isinya lebih panjang dari yang disimpan. */
  terpotong: boolean;
  jenis: JenisEmail;
  link: string;
};
/** Email di daftar gabungan, beserta lamarannya. */
export type EmailTerlacak = Email & { judul: string; perusahaan: string };
export type EmailLowongan = {
  /** Kata yang dicari di pengirim dan perihal. */
  kata: string;
  email: Email[];
  /** `versi` berganti tiap kali Claude menulis ulang. */
  susulan: (Susulan & { versi: string }) | null;
  /** Penerima follow up dan percakapannya; null = belum ada email dari orang yang bisa dibalas. */
  balas: { kepada: string; link: string } | null;
};
export type Susulan = { perihal: string; isi: string };

/** Hanya di aplikasi desktop: email dan izinnya tidak pernah sampai ke server Rolecub. */
export type StatusGmail = {
  alamat: string | null;
  /** Menunggu izin di browser. */
  menunggu: boolean;
  memeriksa: boolean;
  diperiksa: string | null;
  pesan: string;
  /** Berubah tiap ada email baru. */
  versi: number;
};

const menunggu = (b: Lowongan) => b.lamaran?.tahap === "dilamar" || b.lamaran?.tahap === "interview";

/** Tahap yang diusulkan email, kalau memang maju dari tahap sekarang. */
export const usulanTahap = (b: Lowongan): TahapEmail | null => (b.kabar?.usul && menunggu(b) && b.kabar.usul !== b.lamaran!.tahap ? b.kabar.usul : null);

/** Berapa hari tanpa kabar kalau sudah waktunya follow up. Dihitung sampai Gmail terakhir diperiksa: sesudah itu balasannya belum diketahui. */
export function hariTanpaKabar(b: Lowongan): number | null {
  if (!b.kabar || !menunggu(b) || !b.lamaran!.dilamarPada || usulanTahap(b)) return null;
  const terakhir = b.kabar.terakhir ? hariIni(new Date(b.kabar.terakhir)) : "";
  const hari = umurHari(terakhir > b.lamaran!.dilamarPada ? terakhir : b.lamaran!.dilamarPada, hariIni(new Date(b.kabar.diperiksa)));
  return hari >= HARI_FOLLOW_UP ? hari : null;
}
