/** Kriteria pencarian yang tersimpan di database, dan penerapannya ke lowongan yang sudah terambil. */
import fs from "node:fs";
import path from "node:path";
import { BENTUK, type Calon, type Kriteria, linkAman, saringSemua, UMUR_MAKS } from "@rolecub/core";
import { kriteriaSchema } from "@rolecub/core/kriteria";
import { parse } from "smol-toml";
import { type Db, setelan, transaksi } from "../db";

type BarisSaring = Omit<Calon, "perusahaan" | "remote"> & { id: string; link: string; papan: string; remote: boolean | number };

/** null = belum diisi. */
export const bacaKriteria = (db: Db): Kriteria | null => JSON.parse(setelan.baca(db, "kriteria") ?? "null");
export const tulisKriteria = (db: Db, kriteria: Kriteria | null) => setelan.tulis(db, "kriteria", kriteria && JSON.stringify(kriteria));

/** Masukkan yang lolos saringan ke `hasil`; mengembalikan jumlahnya. */
export function saringKe(db: Db, baris: BarisSaring[], kriteria: Kriteria, hari: string) {
  const masuk = db.prepare("INSERT INTO hasil VALUES(?,?,?) ON CONFLICT(id, pencarian) DO UPDATE SET status=excluded.status");
  let n = 0;
  for (const b of baris)
    if (linkAman(b.link)) for (const h of saringSemua({ ...b, perusahaan: b.papan, remote: !!b.remote }, kriteria, hari)) n += Number(masuk.run(b.id, h.pencarian, h.status).changes);
  return n;
}

/** Hasil diganti dengan yang lolos dari semua lowongan yang masih terlihat sejak `sejak`. */
export function gantiHasil(db: Db, kriteria: Kriteria, sejak: string, hari: string) {
  const baris = db.prepare("SELECT id, link, papan, judul, lokasi, remote, bentuk, posting FROM lowongan WHERE terakhir>=? AND remote=1").all(sejak) as unknown as BarisSaring[];
  db.exec("DELETE FROM hasil");
  saringKe(db, baris, kriteria, hari);
}

/** Kriteria baru langsung berlaku untuk yang sudah terambil; termasuk dari kemarin, kalau pengambilan hari ini belum selesai. */
export const terapkanKriteria = (db: Db, kriteria: Kriteria, hari: string) =>
  transaksi(db, () => {
    tulisKriteria(db, kriteria);
    const { sejak } = db.prepare("SELECT date(max(terakhir), '-1 day') sejak FROM lowongan").get() as { sejak: string | null };
    if (sejak) gantiHasil(db, kriteria, sejak, hari);
  });

/** Versi lama menyimpan kriterianya di rolecub.toml. Dipindahkan sekali, lalu berkasnya diganti nama. */
export function pindahkanToml(db: Db, folder: string) {
  const berkas = path.join(folder, "rolecub.toml");
  if (bacaKriteria(db) || !fs.existsSync(berkas)) return;
  try {
    const lama = parse(fs.readFileSync(berkas, "utf-8").replace(/^\uFEFF/, "")) as any;
    tulisKriteria(
      db,
      kriteriaSchema.parse({
        pencarian: lama.pencarian.map((p: any) => ({ ...p, bentuk: p.bentuk.length ? p.bentuk : BENTUK, umur_maksimal_hari: Math.min(p.umur_maksimal_hari, UMUR_MAKS) })),
        abaikan_perusahaan: lama.umum.abaikan_perusahaan,
      }),
    );
    fs.renameSync(berkas, `${berkas}.lama`);
  } catch (error) {
    // tidak terbaca: pengguna mengisinya lagi di aplikasi
    console.error("rolecub.toml tidak bisa dipindahkan:", error);
  }
}
