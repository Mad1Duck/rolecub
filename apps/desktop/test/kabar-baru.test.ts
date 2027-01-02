import assert from "node:assert/strict";
import { test } from "node:test";
import { bukaDb, kode } from "../src/db";
import { ambilBaru, isiKabar, notifikasi } from "../src/kabar-baru";
import { daftar, daftarAktif, simpanLamaran } from "../src/lowongan";
import { Radar } from "../src/radar/radar";

const db = bukaDb(":memory:");
const tambah = (n: number, status = "cocok") => {
  const link = `https://jobs.lever.co/a/${n}`;
  db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever','Acme',?,'Remote',1,'','2026-12-20','','','2026-12-30','2026-12-30',?)").run(link, `Kerja ${n}`, kode(link));
  db.prepare("INSERT INTO hasil VALUES(?,'p',?)").run(kode(link), status);
  return kode(link);
};

test("yang diberitahukan hanya lowongan cocok yang belum pernah, dan belum ditanggapi", () => {
  const satu = tambah(1);
  tambah(2, "cek");
  assert.deepEqual(ambilBaru(db, "2026-12-30").map((l) => l.id), [satu]);
  assert.deepEqual(ambilBaru(db, "2026-12-31"), []);
  const tiga = tambah(3);
  simpanLamaran(db, tambah(4), { tahap: "dilewati", catatan: "" });
  assert.deepEqual(ambilBaru(db, "2026-12-31").map((l) => l.id), [tiga]);
  // tidak tampil lama sekali: dilupakan
  db.exec("DELETE FROM hasil");
  ambilBaru(db, "2027-04-01");
  assert.equal((db.prepare("SELECT count(*) n FROM diberitahu").get() as { n: number }).n, 0);
});

test("yang disisihkan hilang dari daftar begitu tidak lolos saringan lagi", () => {
  const id = tambah(5);
  simpanLamaran(db, id, { tahap: "dilewati", catatan: "gaji kecil" });
  assert.equal(daftar(db).find((l) => l.id === id)!.lamaran!.dilamarPada, null);
  assert.equal(daftarAktif(db).some((l) => l.id === id), false);
  db.prepare("DELETE FROM hasil WHERE id=?").run(id);
  assert.equal(daftar(db).some((l) => l.id === id), false);
});

test("isi notifikasi dan sakelarnya", () => {
  const l = (judul: string) => ({ judul, perusahaan: "Acme" }) as never;
  assert.deepEqual(isiKabar([l("A")]), { title: "1 lowongan baru yang cocok", body: "A di Acme" });
  assert.equal(isiKabar([l("A"), l("B"), l("C")]).body, "A di Acme\nB di Acme\ndan 1 lainnya");
  assert.equal(notifikasi.nyala(db), true);
  notifikasi.atur(db, false);
  assert.equal(notifikasi.nyala(db), false);
  notifikasi.atur(db, true);
  assert.equal(notifikasi.nyala(db), true);
});

test("pengambilan di laptop ini: dikabari sekali saat selesai, tidak saat gagal", async () => {
  const baru = bukaDb(":memory:");
  const kriteria = { pencarian: [{ nama: "p", judul: ["a"], judul_dikecualikan: [], bentuk: ["full-time" as const], menerima: ["asia"], umur_maksimal_hari: 30 }], abaikan_perusahaan: [] };
  const sesudah: string[] = [];
  let kirim: (p: any) => void = () => {};
  const r = new Radar(baru, (_hari, terima) => ((kirim = terima), () => {}), () => {}, Date.now, (karena) => sesudah.push(karena));
  await r.simpanKriteria(kriteria);
  kirim({ tersimpan: 1 });
  kirim({ gagal: "putus" });
  assert.deepEqual(sesudah, ["kriteria"]);
  r.mulai();
  kirim({ selesai: true, catatan: [] });
  assert.deepEqual(sesudah, ["kriteria", "pengambilan"]);
});
