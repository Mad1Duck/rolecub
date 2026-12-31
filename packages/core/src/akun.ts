import type { Lowongan } from "./lowongan";

export type Pengguna = {
  id: string;
  nama: string;
  /** Boleh mengatur sumber lowongan. Hanya untuk tampilan; server selalu memeriksa sendiri. */
  pengelola?: boolean;
};

/** Akun di aplikasi desktop. */
export type StatusAkun = {
  /** false = aplikasinya dibangun tanpa alamat server. */
  tersedia: boolean;
  akun: Pengguna | null;
  /** Menunggu pengguna selesai masuk di browser. */
  menunggu: boolean;
  /** Kenapa gagal masuk, atau kenapa harus masuk lagi. */
  pesan: string;
};

/** Baris daftar dari server; `sidik` = md5 isinya, supaya isi yang sama tidak diunduh lagi. */
export type LowonganServer = Lowongan & { sidik: string; pertama: string; terakhir: string };
export type IsiLowongan = { id: string; isi: string };
