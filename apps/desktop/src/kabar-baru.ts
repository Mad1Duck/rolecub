/** Lowongan cocok yang baru datang, untuk notifikasi Windows sesudah pengambilan selesai. */
import { hariIni, type Lowongan } from "@rolecub/core";
import { type Db, setelan, transaksi } from "./db";
import { daftar } from "./lowongan";

/** Yang sudah selama ini tidak terlihat dilupakan. */
const INGAT_HARI = 60;
const DISEBUT = 2;
const MATI = "notifikasi_mati";

/** Lowongan cocok yang belum pernah diberitahukan. Sesudah ini semuanya dianggap sudah. */
export function ambilBaru(db: Db, hari = hariIni()): Lowongan[] {
  const cocok = daftar(db).filter((l) => l.hasil.some((h) => h.status === "cocok"));
  const sudah = db.prepare("SELECT 1 FROM diberitahu WHERE id=?");
  const baru = cocok.filter((l) => !l.lamaran && !sudah.get(l.id));
  transaksi(db, () => {
    const catat = db.prepare("INSERT OR REPLACE INTO diberitahu VALUES(?,?)");
    for (const l of cocok) catat.run(l.id, hari);
    db.prepare("DELETE FROM diberitahu WHERE hari<date(?,?)").run(hari, `-${INGAT_HARI} day`);
  });
  return baru;
}

export function isiKabar(baru: Lowongan[]) {
  const sisa = baru.length - DISEBUT;
  const nama = baru.slice(0, DISEBUT).map((l) => `${l.judul} di ${l.perusahaan}`);
  return { title: `${baru.length} lowongan baru yang cocok`, body: [...nama, ...(sisa > 0 ? [`dan ${sisa} lainnya`] : [])].join("\n") };
}

export const notifikasi = {
  nyala: (db: Db) => !setelan.baca(db, MATI),
  atur: (db: Db, nyala: boolean) => setelan.tulis(db, MATI, nyala ? null : "ya"),
};
