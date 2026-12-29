/** Penilaian Claude: seberapa cocok satu lowongan dengan CV. */
export type Kecocokan = {
  /** 0-100 */
  skor: number;
  ringkas: string;
  kuat: string[];
  kurang: string[];
  /** Dinilai dengan CV yang sudah diganti. */
  usang: boolean;
};

export type Pertanyaan = {
  label: string;
  wajib: boolean;
  /** Kosong = jawaban bebas. */
  pilihan: string[];
  /** Boleh lebih dari satu pilihan, satu per baris. */
  banyak: boolean;
  /** Nama kolom di formulir aslinya, supaya bisa diisi otomatis. */
  kolom?: string;
};
export type Jawaban = Pertanyaan & {
  isi: string;
  /** Yang harus dilengkapi pengguna sendiri, karena tidak ada di CV. */
  tanya: string;
};
export type Draf = {
  surat: string;
  jawaban: Jawaban[];
  /** false = pertanyaan formulirnya tidak bisa dibaca dari sini. */
  formulir: boolean;
  usang: boolean;
};

export type Cv = {
  nama: string;
  fakta: string;
  diunggah: string;
  /** Hanya di aplikasi desktop: isi CV yang sudah dibaca Claude. null = belum dibaca. */
  teks?: string | null;
};

export type StatusAi = {
  /** API key Claude terpasang di server. */
  siap: boolean;
  /** Hanya di aplikasi desktop: key yang disamarkan, null = belum dipasang. */
  kunci?: string | null;
  /** Hanya di aplikasi desktop: CV sedang dibaca Claude. */
  membaca?: boolean;
  cv: Cv | null;
  /** Lowongan yang sedang atau menunggu dinilai, dan yang drafnya sedang dibuat. */
  menilai: string[];
  menyusun: string[];
  gagal: { jenis: "nilai" | "draf" | "cv"; id: string; pesan: string }[];
};

/** Formulir perusahaan yang sedang terbuka di aplikasi desktop. */
export type StatusLamar = {
  id: string;
  judul: string;
  perusahaan: string;
  keadaan: "memuat" | "siap" | "gagal" | "terkirim";
  /** Jumlah kolom yang terisi otomatis, dan label kolom wajib yang masih kosong. */
  terisi: number;
  kosong: string[];
  pesan: string;
} | null;
/** Tinggi bilah aplikasi di atas formulir, dalam piksel CSS. */
export const TINGGI_BILAH = 64;

export const TEKS_CV_MAKS = 30_000;
export const FAKTA_MAKS = 5000;
export const CV_MAKS_MB = 5;
