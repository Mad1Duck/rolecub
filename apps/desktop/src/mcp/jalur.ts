/** Cara jembatan.ts menghubungi aplikasi: satu permintaan dan satu jawaban per sambungan, masing-masing satu baris JSON. */
export const BERKAS_JALUR = "sambungan-claude.json";
/** Isi BERKAS_JALUR. Ditulis selama sambungannya menyala, dengan nama dan token baru tiap kali. */
export type Jalur = { pipa: string; token: string };
/** `alat` null = minta daftar alatnya. */
export type Permintaan = { token: string; alat: string | null; isi?: unknown };
export type Jawaban = { hasil: unknown } | { galat: string };
