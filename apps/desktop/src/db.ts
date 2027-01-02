/** Satu berkas SQLite untuk semuanya. Tabel `papan` dan `lowongan` sama dengan milik pengambil Python, jadi berkas lamanya bisa langsung dipakai. */
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

/** Kode lowongan di alamat halaman; tetap sama untuk link yang sama. */
export const kode = (link: string) => createHash("sha256").update(link).digest("hex").slice(0, 24);

export function bukaDb(berkas: string): Db {
  const db = new DatabaseSync(berkas, { timeout: 10_000 });
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL");
  db.function("kode", { deterministic: true }, (link) => kode(String(link)));
  const { user_version: versi } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  if (versi < 1)
    transaksi(db, () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS papan(sistem TEXT, papan TEXT, hari TEXT, status TEXT, jumlah INT, PRIMARY KEY(sistem, papan));
        CREATE TABLE IF NOT EXISTS lowongan(link TEXT PRIMARY KEY, sistem TEXT, papan TEXT, judul TEXT, lokasi TEXT, remote INT, bentuk TEXT,
          posting TEXT, tenggat TEXT, isi TEXT, pertama TEXT, terakhir TEXT);
        CREATE INDEX IF NOT EXISTS lowongan_papan ON lowongan(sistem, papan);
        ALTER TABLE lowongan ADD COLUMN id TEXT;
        UPDATE lowongan SET id=kode(link);
        CREATE UNIQUE INDEX lowongan_id ON lowongan(id);
        CREATE TABLE hasil(id TEXT NOT NULL REFERENCES lowongan(id), pencarian TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(id, pencarian));
        CREATE TABLE lamaran(id TEXT PRIMARY KEY REFERENCES lowongan(id), tahap TEXT NOT NULL, catatan TEXT NOT NULL, dilamar_pada TEXT);
        CREATE TABLE cv(satu INT PRIMARY KEY CHECK(satu=1), nama TEXT NOT NULL, berkas BLOB NOT NULL, versi TEXT NOT NULL, diunggah TEXT NOT NULL, teks TEXT, kontak TEXT, fakta TEXT NOT NULL DEFAULT '');
        CREATE TABLE kecocokan(id TEXT PRIMARY KEY REFERENCES lowongan(id), versi TEXT NOT NULL, skor INT NOT NULL, ringkas TEXT NOT NULL, kuat TEXT NOT NULL, kurang TEXT NOT NULL);
        CREATE TABLE draf(id TEXT PRIMARY KEY REFERENCES lowongan(id), versi TEXT NOT NULL, surat TEXT NOT NULL, jawaban TEXT NOT NULL, formulir INT NOT NULL);
        CREATE TABLE setelan(kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL);
        PRAGMA user_version=1`);
    });
  // lamaran yang belum sampai ke server; `n` berganti tiap perubahan
  if (versi < 2) db.exec("CREATE TABLE kirim(id TEXT PRIMARY KEY, n TEXT NOT NULL); PRAGMA user_version=2");
  if (versi < 3)
    transaksi(db, () =>
      db.exec(`
        CREATE TABLE email(lowongan TEXT NOT NULL REFERENCES lowongan(id) ON DELETE CASCADE, id TEXT NOT NULL, utas TEXT NOT NULL, waktu TEXT NOT NULL, masuk INT NOT NULL, dari TEXT NOT NULL, balas TEXT NOT NULL,
          perihal TEXT NOT NULL, isi TEXT NOT NULL, jenis TEXT NOT NULL, diurus INT NOT NULL DEFAULT 0, PRIMARY KEY(lowongan, id));
        CREATE TABLE kata_email(lowongan TEXT PRIMARY KEY REFERENCES lowongan(id) ON DELETE CASCADE, kata TEXT NOT NULL);
        CREATE TABLE susulan(lowongan TEXT PRIMARY KEY REFERENCES lowongan(id) ON DELETE CASCADE, perihal TEXT NOT NULL, isi TEXT NOT NULL, versi TEXT NOT NULL);
        PRAGMA user_version=3`),
    );
  // token tiap panggilan Claude; `biaya` dalam dolar menurut harga saat itu
  if (versi < 4) db.exec("CREATE TABLE pemakaian(hari TEXT NOT NULL, jenis TEXT NOT NULL, model TEXT NOT NULL, masuk INT NOT NULL, keluar INT NOT NULL, biaya REAL NOT NULL); PRAGMA user_version=4");
  // yang sudah pernah diberitahukan; yang sudah ada sebelum tabel ini dianggap sudah. `hari` = terakhir terlihat
  if (versi < 5) transaksi(db, () => db.exec("CREATE TABLE diberitahu(id TEXT PRIMARY KEY, hari TEXT NOT NULL); INSERT INTO diberitahu SELECT DISTINCT id, date('now') FROM hasil; PRAGMA user_version=5"));
  return db;
}

export function transaksi<T>(db: Db, kerja: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const hasil = kerja();
    db.exec("COMMIT");
    return hasil;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const setelan = {
  baca: (db: Db, kunci: string) => (db.prepare("SELECT nilai FROM setelan WHERE kunci=?").get(kunci) as { nilai: string } | undefined)?.nilai ?? null,
  tulis: (db: Db, kunci: string, nilai: string | null) =>
    nilai === null ? db.prepare("DELETE FROM setelan WHERE kunci=?").run(kunci) : db.prepare("INSERT INTO setelan VALUES(?,?) ON CONFLICT(kunci) DO UPDATE SET nilai=excluded.nilai").run(kunci, nilai),
};
