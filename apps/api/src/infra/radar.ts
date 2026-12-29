/** Bentuk keluaran `radar.py --json` dan cara menyimpannya ke Postgres. */
import { linkAman, STATUS } from "@loker/core";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "@app/config/tokens";
import { hasil, impor, lamaran, lowongan } from "./database/schema";

const kosong = z.string().transform((v) => v || null);
const barisSchema = z.object({
  pencarian: z.string().min(1),
  status: z.enum(STATUS),
  sistem: z.string(),
  perusahaan: z.string(),
  judul: z.string(),
  lokasi: z.string(),
  bentuk: kosong,
  posting: z.iso.date(),
  tenggat: kosong.pipe(z.iso.date().nullable()),
  pertama: z.iso.date(),
  terakhir: z.iso.date(),
  link: z.string().refine(linkAman),
  isi: z.string(),
});
export type Baris = z.infer<typeof barisSchema>;

/** Satu baris keluaran radar.py. */
export const keluaranSchema = z.union([
  z.object({ kemajuan: z.string() }),
  z.object({ hasil: z.array(barisSchema) }),
  z.object({ selesai: z.object({ hari: z.iso.date(), hasil: z.array(barisSchema) }) }),
]);
export type Radar = { hari: string; hasil: Baris[] };

async function masukkan(tx: Tx, baris: Baris[]) {
  // data contoh dibuang begitu ada data asli
  const contoh = tx.select({ id: lowongan.id }).from(lowongan).where(eq(lowongan.sistem, "contoh"));
  await tx.delete(lamaran).where(sql`${lamaran.lowonganId} in ${contoh}`);
  await tx.delete(lowongan).where(eq(lowongan.sistem, "contoh"));

  // satu lowongan bisa cocok untuk beberapa pencarian
  const unik = [...new Map(baris.map(({ pencarian: _, status: __, ...b }) => [b.link, b])).values()];
  const id = new Map<string, string>();
  for (let i = 0; i < unik.length; i += 500) {
    const baru = await tx
      .insert(lowongan)
      .values(unik.slice(i, i + 500))
      .onConflictDoUpdate({
        target: lowongan.link,
        set: Object.fromEntries((["sistem", "perusahaan", "judul", "lokasi", "bentuk", "posting", "tenggat", "isi", "pertama", "terakhir"] as const).map((k) => [k, sql.raw(`excluded.${k}`)])),
      })
      .returning({ id: lowongan.id, link: lowongan.link });
    for (const b of baru) id.set(b.link, b.id);
  }
  for (let i = 0; i < baris.length; i += 500) {
    await tx
      .insert(hasil)
      .values(baris.slice(i, i + 500).map((b) => ({ lowonganId: id.get(b.link)!, pencarian: b.pencarian, status: b.status })))
      .onConflictDoUpdate({ target: [hasil.lowonganId, hasil.pencarian], set: { status: sql.raw("excluded.status") } });
  }
}

/** Selagi pengambilan berjalan: tambahkan yang baru, hasil lama dibiarkan. */
export const tambahHasil = (db: Db | Tx, baris: Baris[]) => db.transaction((tx) => masukkan(tx, baris));

/** Di akhir pengambilan: hasil lama diganti seluruhnya. Lamaran tidak diubah. */
export const gantiHasil = (db: Db | Tx, radar: Radar) =>
  db.transaction(async (tx) => {
    await tx.delete(hasil);
    await masukkan(tx, radar.hasil);
    await tx.insert(impor).values({ hari: radar.hari });
  });
