/** Beda dua kriteria, untuk diperiksa pengguna sebelum usulan disetujui. */
import type { Kriteria, Pencarian } from "./kriteria";

/** `nama` null = berlaku untuk semua pencarian. */
export type Beda = { nama: string | null; jenis: "baru" | "dihapus" | "berubah"; ubah: { label: string; tambah: string[]; hapus: string[] }[] };

/** Satu-satunya kolom yang isinya bukan daftar. */
export const LABEL_UMUR = "Diposting paling lama";
const KOLOM: [string, (p: Pencarian) => string[]][] = [
  ["Judul pekerjaan", (p) => p.judul],
  ["Judul yang dihindari", (p) => p.judul_dikecualikan],
  ["Wilayah", (p) => p.menerima],
  ["Bentuk kerja", (p) => p.bentuk],
  [LABEL_UMUR, (p) => [`${p.umur_maksimal_hari} hari`]],
];
const tanpa = (isi: string[], lain: string[]) => isi.filter((x) => !lain.some((y) => y.toLowerCase() === x.toLowerCase()));
const banding = (label: string, lama: string[], baru: string[]) => {
  const ubah = { label, tambah: tanpa(baru, lama), hapus: tanpa(lama, baru) };
  return ubah.tambah.length + ubah.hapus.length ? [ubah] : [];
};

/** Kosong = tidak ada yang berubah. */
export function bedaKriteria(lama: Kriteria, baru: Kriteria): Beda[] {
  const cari = (k: Kriteria, nama: string) => k.pencarian.find((p) => p.nama.toLowerCase() === nama.toLowerCase());
  const hasil: Beda[] = baru.pencarian.flatMap((p) => {
    const l = cari(lama, p.nama);
    const ubah = KOLOM.flatMap(([label, isi]) => banding(label, l ? isi(l) : [], isi(p)));
    return ubah.length ? [{ nama: p.nama, jenis: l ? ("berubah" as const) : ("baru" as const), ubah }] : [];
  });
  for (const p of lama.pencarian) if (!cari(baru, p.nama)) hasil.push({ nama: p.nama, jenis: "dihapus", ubah: [] });
  const abaikan = banding("Perusahaan yang diabaikan", lama.abaikan_perusahaan, baru.abaikan_perusahaan);
  return abaikan.length ? [...hasil, { nama: null, jenis: "berubah", ubah: abaikan }] : hasil;
}
