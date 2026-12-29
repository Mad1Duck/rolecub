import { STATUS } from "@loker/core";
import { z } from "zod";

export const cariSchema = z.object({
  pencarian: z.string().trim().max(50).optional(),
  status: z.enum(STATUS).optional(),
  cari: z.string().trim().max(100).optional(),
  /** hasil = hasil saringan terakhir, lamaran = hanya yang dilacak, semua = keduanya. */
  lingkup: z.enum(["hasil", "lamaran", "semua"]).default("hasil"),
});
export type Cari = z.infer<typeof cariSchema>;
