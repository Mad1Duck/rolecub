/** Kriteria pencarian milik satu pengguna. Dipakai server, aplikasi desktop, dan halaman. */
import { z } from "zod";
import { BENTUK, UMUR_MAKS } from "./lowongan";

const daftar = (nama: string) => z.array(z.string().trim().min(1).max(80)).max(60, `${nama}: paling banyak 60`);
const pencarianSchema = z.object({
  nama: z.string().trim().min(1, "Nama pencarian belum diisi").max(40),
  judul: daftar("Judul").min(1, "Judul pekerjaan belum diisi"),
  judul_dikecualikan: daftar("Judul yang dihindari"),
  bentuk: z.array(z.enum(BENTUK)).min(1, "Pilih minimal satu bentuk kerja"),
  menerima: daftar("Wilayah").min(1, "Wilayah belum diisi"),
  umur_maksimal_hari: z.number("Umur lowongan belum diisi").int().min(1, "Umur lowongan minimal 1 hari").max(UMUR_MAKS, `Umur lowongan paling lama ${UMUR_MAKS} hari`),
});
export type Pencarian = z.infer<typeof pencarianSchema>;

export const kriteriaSchema = z.object({
  pencarian: z
    .array(pencarianSchema)
    .min(1, "Belum ada pencarian")
    .max(10, "Paling banyak 10 pencarian")
    .refine((p) => new Set(p.map((x) => x.nama.toLowerCase())).size === p.length, "Nama pencarian tidak boleh sama"),
  abaikan_perusahaan: daftar("Perusahaan"),
});
export type Kriteria = z.infer<typeof kriteriaSchema>;
