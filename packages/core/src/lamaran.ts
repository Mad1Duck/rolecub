export const TAHAP = ["disimpan", "dilamar", "interview", "diterima", "ditolak"] as const;
export type Tahap = (typeof TAHAP)[number];

export const NAMA_TAHAP: Record<Tahap, string> = {
  disimpan: "Disimpan",
  dilamar: "Dilamar",
  interview: "Interview",
  diterima: "Diterima",
  ditolak: "Ditolak",
};

/** Target tahap 3 di whitepaper: 5 lamaran terkirim dalam 4 minggu. */
export const TARGET_LAMARAN = 5;

/** Selain "disimpan", lamarannya sudah terkirim. Tanggal pertama dipertahankan. */
export const tanggalLamar = (tahap: Tahap, sebelumnya: string | null, hariIni: string) => (tahap === "disimpan" ? null : (sebelumnya ?? hariIni));

export type Lamaran = { tahap: Tahap; catatan: string; dilamarPada: string | null };
