import { type DetailLowongan, hariIni, type Lamaran, type Lowongan, type Tahap, tanggalLamar, tanpaKembar } from "@rolecub/core";
import { type Db, transaksi } from "./db";
import { Galat } from "./galat";

const PILIH = `SELECT l.*, m.tahap, m.catatan, m.dilamar_pada, k.skor, k.ringkas, k.kuat, k.kurang, k.versi IS NOT (SELECT versi FROM cv) usang,
  (SELECT json_group_array(json_object('pencarian', pencarian, 'status', status)) FROM (SELECT * FROM hasil h WHERE h.id=l.id ORDER BY pencarian)) hasil,
  (SELECT nilai FROM setelan WHERE kunci='gmail_diperiksa') diperiksa,
  (SELECT max(waktu) FROM email WHERE lowongan=l.id AND jenis<>'konfirmasi') kabar,
  (SELECT jenis FROM email WHERE lowongan=l.id AND diurus=0 AND jenis IN ('interview','diterima','ditolak') ORDER BY waktu DESC LIMIT 1) usul
  FROM lowongan l LEFT JOIN lamaran m ON m.id=l.id LEFT JOIN kecocokan k ON k.id=l.id`;

const bentuk = (b: any): Lowongan => ({
  id: b.id, sistem: b.sistem, perusahaan: b.papan, judul: b.judul, lokasi: b.lokasi, bentuk: b.bentuk || null, posting: b.posting, tenggat: b.tenggat || null, link: b.link,
  hasil: JSON.parse(b.hasil),
  lamaran: b.tahap ? { tahap: b.tahap, catatan: b.catatan, dilamarPada: b.dilamar_pada } : null,
  kecocokan: b.ringkas === null ? null : { skor: b.skor, ringkas: b.ringkas, kuat: JSON.parse(b.kuat), kurang: JSON.parse(b.kurang), usang: !!b.usang },
  kabar: b.tahap && b.diperiksa ? { terakhir: b.kabar, diperiksa: b.diperiksa, usul: b.usul } : null,
});

/** Hasil saringan terakhir ditambah yang sedang dilacak, terbaru dulu. Yang disisihkan ikut selama masih lolos saringan. */
export const daftar = (db: Db): Lowongan[] =>
  tanpaKembar(db.prepare(`${PILIH} WHERE l.id IN (SELECT id FROM hasil UNION SELECT id FROM lamaran WHERE tahap<>'dilewati') ORDER BY l.posting DESC, l.papan, l.id`).all().map(bentuk));

/** Tanpa yang disisihkan pengguna. */
export const daftarAktif = (db: Db) => daftar(db).filter((l) => l.lamaran?.tahap !== "dilewati");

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

export const hapusLamaran = (db: Db, id: string) =>
  transaksi(db, () => {
    // yang tidak lagi dilacak tidak perlu disimpan emailnya
    for (const [tabel, kolom] of [["lamaran", "id"], ["email", "lowongan"], ["kata_email", "lowongan"], ["susulan", "lowongan"]]) db.prepare(`DELETE FROM ${tabel} WHERE ${kolom}=?`).run(id);
  });
