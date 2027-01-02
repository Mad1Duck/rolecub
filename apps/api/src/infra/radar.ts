/** Bentuk keluaran `radar.py --json` dan cara menyimpannya ke Postgres. */
import { linkAman, type RincianRadar } from "@rolecub/core";
import { and, eq, inArray, lt, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "@app/config/tokens";
import { kode, sidik } from "@app/shared/kode";
import { impor, lamaran, lowongan } from "./database/schema";

/** Yang sudah selama ini tidak terlihat dan tidak dilacak siapa pun dihapus. */
const SIMPAN_HARI = 30;

const kosong = z.string().transform((v) => v || null);
// Postgres menolak karakter nol di teks
const teks = z.string().transform((v) => v.replaceAll("\0", ""));
const barisSchema = z.object({
  sistem: z.string(),
  perusahaan: teks,
  judul: teks,
  lokasi: teks,
  bentuk: kosong,
  posting: z.iso.date(),
  tenggat: kosong.pipe(z.iso.date().nullable()),
  pertama: z.iso.date(),
  terakhir: z.iso.date(),
  link: teks.refine(linkAman),
  isi: teks,
});
export type Baris = z.infer<typeof barisSchema>;

const jumlah = z.number().int().nonnegative();
const rincianSchema = z.object({
  sumber: z.array(z.object({ sistem: z.string(), keadaan: z.enum(["menunggu", "jalan", "selesai", "gagal"]), lowongan: jumlah, perusahaan: jumlah.optional() })),
  perusahaan: z.object({ selesai: jumlah, total: jumlah }),
  terbaru: z.array(z.object({ sistem: z.string(), papan: z.string(), lowongan: jumlah })),
}) satisfies z.ZodType<RincianRadar>;

/** Satu baris keluaran radar.py. `akhir` = semuanya sekali lagi, sebelum `selesai`. */
export const keluaranSchema = z.union([
  z.object({ kemajuan: z.string(), rincian: rincianSchema.optional() }),
  z.object({ hasil: z.array(barisSchema) }),
  z.object({ akhir: z.array(barisSchema) }),
  z.object({ selesai: z.object({ hari: z.iso.date() }) }),
]);

const DIPERBARUI = ["sistem", "perusahaan", "judul", "lokasi", "bentuk", "posting", "tenggat", "isi", "sidik", "terakhir"] as const;

export async function simpanLowongan(db: Db | Tx, baris: Baris[]) {
  const unik = [...new Map(baris.map((b) => [b.link, { ...b, id: kode(b.link), sidik: sidik(b.isi) }])).values()];
  for (let i = 0; i < unik.length; i += 200)
    await db
      .insert(lowongan)
      .values(unik.slice(i, i + 200))
      .onConflictDoUpdate({ target: lowongan.id, set: Object.fromEntries(DIPERBARUI.map((k) => [k, sql.raw(`excluded.${k}`)])) });
}

/** Mulai sekarang hanya lowongan yang terlihat sejak `hari` yang masih dianggap buka. */
export const selesaikan = (db: Db | Tx, hari: string) =>
  db.transaction(async (tx) => {
    await tx.insert(impor).values({ hari });
    const lama = lt(lowongan.terakhir, sql`${hari}::date - ${SIMPAN_HARI}::int`);
    // yang disisihkan tidak ikut menahan lowongannya
    await tx.delete(lamaran).where(and(eq(lamaran.tahap, "dilewati"), inArray(lamaran.lowonganId, tx.select({ id: lowongan.id }).from(lowongan).where(lama))));
    const dilacak = tx.select({ ada: sql`1` }).from(lamaran).where(eq(lamaran.lowonganId, lowongan.id));
    await tx.delete(lowongan).where(and(lama, notExists(dilacak)));
  });
