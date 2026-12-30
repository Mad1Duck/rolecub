import { type DetailLowongan, hariIni, type Lamaran, type Lowongan, type Tahap, tanggalLamar } from "@rolecub/core";
import type { Db } from "./db";
import { Galat } from "./galat";

const PILIH = `SELECT l.*, m.tahap, m.catatan, m.dilamar_pada, k.skor, k.ringkas, k.kuat, k.kurang, k.versi IS NOT (SELECT versi FROM cv) usang,
  (SELECT json_group_array(json_object('pencarian', pencarian, 'status', status)) FROM (SELECT * FROM hasil h WHERE h.id=l.id ORDER BY pencarian)) hasil
  FROM lowongan l LEFT JOIN lamaran m ON m.id=l.id LEFT JOIN kecocokan k ON k.id=l.id`;

const bentuk = (b: any): Lowongan => ({
  id: b.id, perusahaan: b.papan, judul: b.judul, lokasi: b.lokasi, bentuk: b.bentuk || null, posting: b.posting, tenggat: b.tenggat || null, link: b.link,
  hasil: JSON.parse(b.hasil),
  lamaran: b.tahap ? { tahap: b.tahap, catatan: b.catatan, dilamarPada: b.dilamar_pada } : null,
  kecocokan: b.ringkas === null ? null : { skor: b.skor, ringkas: b.ringkas, kuat: JSON.parse(b.kuat), kurang: JSON.parse(b.kurang), usang: !!b.usang },
});

/** Hasil saringan terakhir ditambah yang sedang dilacak, terbaru dulu. */
export const daftar = (db: Db): Lowongan[] =>
  db.prepare(`${PILIH} WHERE l.id IN (SELECT id FROM hasil UNION SELECT id FROM lamaran) ORDER BY l.posting DESC, l.papan, l.id`).all().map(bentuk);

export function detail(db: Db, id: string): DetailLowongan {
  const b = db.prepare(`${PILIH} WHERE l.id=?`).get(id) as any;
  if (!b) throw new Galat(404, "Lowongan tidak ditemukan");
  return { ...bentuk(b), isi: b.isi, pertama: b.pertama, terakhir: b.terakhir };
}

export function simpanLamaran(db: Db, id: string, { tahap, catatan }: { tahap: Tahap; catatan: string }): Lamaran {
  const lama = detail(db, id).lamaran;
  const dilamarPada = tanggalLamar(tahap, lama?.dilamarPada ?? null, hariIni());
  db.prepare("INSERT OR REPLACE INTO lamaran VALUES(?,?,?,?)").run(id, tahap, catatan, dilamarPada);
  return { tahap, catatan, dilamarPada };
}

export const hapusLamaran = (db: Db, id: string) => void db.prepare("DELETE FROM lamaran WHERE id=?").run(id);
