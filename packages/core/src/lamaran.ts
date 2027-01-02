export const TAHAP = ["disimpan", "dilamar", "interview", "diterima", "ditolak", "dilewati"] as const;
export type Tahap = (typeof TAHAP)[number];

export const NAMA_TAHAP: Record<Tahap, string> = {
  disimpan: "Disimpan",
  dilamar: "Dilamar",
  interview: "Interview",
  diterima: "Diterima",
  ditolak: "Ditolak",
  dilewati: "Tidak tertarik",
};

/** Target tahap 3 di whitepaper: 5 lamaran terkirim dalam 4 minggu. */
export const TARGET_LAMARAN = 5;

/** Yang hanya disimpan atau disisihkan belum dilamar. */
export const terkirim = (tahap?: Tahap) => !!tahap && tahap !== "disimpan" && tahap !== "dilewati";

/** Tanggal pertama dipertahankan selama lamarannya terkirim. */
export const tanggalLamar = (tahap: Tahap, sebelumnya: string | null, hariIni: string) => (terkirim(tahap) ? (sebelumnya ?? hariIni) : null);

export type Lamaran = { tahap: Tahap; catatan: string; dilamarPada: string | null };
