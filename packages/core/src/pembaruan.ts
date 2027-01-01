/** Hanya di aplikasi desktop. */
export type StatusPembaruan = {
  /** Versi yang sedang berjalan. */
  versi: string;
  /** false = tidak dipasang lewat pemasang, jadi tidak bisa diperbarui. */
  bisa: boolean;
  /** Versi baru yang sedang diunduh. */
  mengunduh: string | null;
  /** Versi baru yang sudah terunduh dan tinggal dipasang. */
  siap: string | null;
};
