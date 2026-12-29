/** Kriteria pencarian dari loker.toml. Isian salah ketik ditolak, bukan diabaikan. */
import { parse } from "smol-toml";
import { z } from "zod";
import { API } from "./papan";

const teks = z.array(z.string().trim().min(1));
const angka = z.number().int().min(1);
const skema = z.strictObject({
  umum: z.strictObject({ sumber: z.array(z.enum(Object.keys(API) as [keyof typeof API])).min(1), jumlah_papan: angka, benih: angka, abaikan_perusahaan: teks }),
  pencarian: z
    .array(
      z.strictObject({
        nama: z.string().trim().min(1),
        judul: teks.min(1),
        judul_dikecualikan: teks,
        bentuk: z.array(z.enum(["full-time", "part-time", "kontrak", "magang"])),
        menerima: teks.min(1),
        umur_maksimal_hari: angka,
      }),
    )
    .min(1),
});
export type Kriteria = z.infer<typeof skema>;
export type Pencarian = Kriteria["pencarian"][number];

export function bacaKriteria(isi: string): Kriteria {
  let data: unknown;
  try {
    data = parse(isi.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`Kriteria tidak bisa dibaca: ${String((error as Error).message).split("\n")[0]}`);
  }
  const hasil = skema.safeParse(data);
  if (hasil.success) return hasil.data;
  const [salah] = hasil.error.issues;
  throw new Error(`Kriteria keliru di ${salah!.path.join(".") || "berkas"}: ${"keys" in salah! ? `isian tidak dikenal ${(salah.keys as string[]).join(", ")}` : salah!.message}`);
}
