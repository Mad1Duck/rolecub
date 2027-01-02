import type { Kriteria } from "./kriteria";

/** Model yang bisa dipilih, dari yang termurah. Harga dalam dolar per sejuta token; periksa lagi di halaman harga Claude saat menambah model. */
export const MODEL = {
  "claude-haiku-5-5": { nama: "Haiku 5.5", ciri: "paling hemat", masuk: 0.1, keluar: 0.5, cache: 0.01 },
  "claude-sonnet-5-6": { nama: "Sonnet 5.6", ciri: "seimbang", masuk: 2, keluar: 10, cache: 0.1 },
  "claude-opus-5-6": { nama: "Opus 5.6", ciri: "paling teliti", masuk: 4, keluar: 20, cache: 0.2 },
} as const;
export type Model = keyof typeof MODEL;
export const DAFTAR_MODEL = Object.keys(MODEL) as [Model, ...Model[]];
/** `nilai` untuk menilai lowongan, `tulis` untuk membaca CV dan semua tulisan. */
export type PilihanModel = { nilai: Model; tulis: Model };
export type Token = { masuk: number; keluar: number; cacheTulis?: number; cacheBaca?: number };
/** Harga dalam dolar. Menulis cache 1,25 kali harga token masuk. */
export const biaya = (model: Model, t: Token) => {
  const h = MODEL[model];
  return (t.masuk * h.masuk + (t.cacheTulis ?? 0) * h.masuk * 1.25 + (t.cacheBaca ?? 0) * h.cache + t.keluar * h.keluar) / 1e6;
};
/** Perkiraan sebelum menilai. `jumlah` = yang benar-benar akan dinilai. */
export type Taksiran = { jumlah: number; masuk: number; keluar: Record<Model, number> };
/** Paling banyak dinilai sekali tekan. */
export const NILAI_MAKS = 500;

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
  /** Isi CV yang sudah dibaca Claude. null = belum dibaca. */
  teks: string | null;
};

/** Paling banyak dinilai sekali klik lewat aplikasi Claude, supaya jatah langganannya tidak cepat habis. */
export const MINTA_MAKS = 20;
export const GAYA_SURAT = { singkat: "Lebih singkat", formal: "Lebih formal", terjemah: "Terjemahkan" } as const;
export type GayaSurat = keyof typeof GAYA_SURAT;
/** Tombol yang membuka aplikasi Claude dengan perintah siap kirim. */
export type MintaClaude = { jenis: "nilai"; lowongan: string[] } | { jenis: "pilih" } | { jenis: "rutin" } | { jenis: "kriteria" } | { jenis: "lamar"; id: string } | { jenis: "surat"; id: string; gaya: GayaSurat };

/** Usulan dari aplikasi Claude yang menunggu persetujuan pengguna. `hilang` = lowongan yang sekarang tampil dan tidak lagi lolos, `layak` = di antaranya yang skornya tinggi. */
export type UsulanKriteria = { id: string; kriteria: Kriteria; alasan: string[]; hilang: number; layak: number };

/** Hanya di aplikasi desktop: CV dan API key tidak pernah sampai ke server. */
export type StatusAi = {
  /** API key Claude terpasang. */
  siap: boolean;
  /** Key yang disamarkan, null = belum dipasang. */
  kunci: string | null;
  model: PilihanModel;
  /** Biaya bulan ini dalam dolar, dihitung dari token yang dilaporkan Claude. */
  terpakai: number;
  /** CV sedang dibaca Claude. */
  membaca: boolean;
  cv: Cv | null;
  /** Lowongan yang sedang atau menunggu dinilai, dan yang drafnya sedang dibuat. */
  menilai: string[];
  menyusun: string[];
  /** Lowongan yang follow up-nya sedang ditulis. */
  menyusul: string[];
  /** Sambungan dengan aplikasi Claude (MCP). `terdaftar` = sudah ditulis di pengaturan aplikasi Claude. `berubah` naik tiap kali isinya menyimpan sesuatu, `draf` berisi lowongan yang drafnya ia tulis dan urutannya. */
  sambungan: {
    aktif: boolean;
    /** Tombol AI memakai aplikasi Claude, bukan API key. */
    utama: boolean;
    terdaftar: boolean;
    terakhir: string | null;
    berubah: number;
    draf: Record<string, number>;
    /** Penilaian yang sedang diminta lewat tombol. */
    diminta: { jumlah: number; sisa: number } | null;
    /** Yang sudah dikerjakan Claude sejak rutinitas harian dimulai. */
    rutin: { dinilai: number; dibintangi: number; draf: number } | null;
    usulan: UsulanKriteria | null;
  };
  gagal: { jenis: "nilai" | "draf" | "susulan" | "cv"; id: string; pesan: string }[];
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

/** Panjang permintaan saat kriteria diisi dengan AI. */
export const PERMINTAAN_MAKS = 1000;
export const TEKS_CV_MAKS = 30_000;
export const FAKTA_MAKS = 5000;
export const CV_MAKS_MB = 5;

/** Pesan saat saldo API kosong; layar mengenalinya untuk menampilkan tombol isi saldo. */
export const SALDO_HABIS = "Saldo API Claude habis. Langganan bulanan Claude tidak termasuk API, jadi saldonya diisi terpisah.";
