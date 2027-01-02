import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import type { Kriteria, Pengguna } from "@rolecub/core";
import { Akun, GalatServer, type Minta } from "../src/akun";
import { bukaDb, type Db, kode, setelan } from "../src/db";
import { daftar, hapusLamaran, simpanLamaran } from "../src/lowongan";
import { bacaKriteria, tulisKriteria } from "../src/radar/kriteria";
import { dengarServer } from "../src/langsung";
import { bawaData, Sinkron } from "../src/sinkron";

const folder = (t: TestContext) => {
  const f = fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-uji-"));
  t.after(() => fs.rmSync(f, { recursive: true }));
  return f;
};
const balik = (b: Buffer) => Buffer.from(b).reverse();
const brankas = { kunci: async (t: string) => balik(Buffer.from(t)), buka: async (b: Buffer) => balik(b).toString() };
const TOKEN = "token-rahasia-1234567890";

async function siapkanAkun(t: TestContext) {
  const s = { habis: false, tantangan: "", minta: [] as string[], ganti: [] as (string | null)[], buang: [] as string[] };
  // server tiruan: kode "sah" berlaku untuk rahasia yang cocok dengan tantangannya
  const server = createServer(async (req, res) => {
    let isi = "";
    for await (const d of req) isi += d;
    s.minta.push(`${req.method} ${req.url}`);
    const jawab = (status: number, data: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
    if (req.url === "/api/v1/akun/tukar") {
      const { kode, rahasia } = JSON.parse(isi);
      const sah = kode === "sah" && createHash("sha256").update(rahasia).digest("hex") === s.tantangan;
      return void (sah ? jawab(200, { token: TOKEN, akun: { id: "a-1", nama: "Ana" } }) : jawab(400, { error: { message: "Kode masuk tidak berlaku." } }));
    }
    if (s.habis || req.headers.authorization !== `Bearer ${TOKEN}`) return void jawab(401, { error: { message: "Masuk dulu" } });
    jawab(200, { oke: true });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const berkas = path.join(folder(t), "akun.json");
  const alamat = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let browser = "";
  const buat = () =>
    new Akun({ server: alamat, berkas, brankas, bukaBrowser: async (a) => void (browser = a), siarkan: () => {}, ganti: (a) => s.ganti.push(a?.id ?? null), buang: (a) => s.buang.push(a.id) });
  const akun = buat();
  t.after(() => (akun.berhenti(), server.closeAllConnections(), server.close()));
  /** Yang dilakukan browser sesudah pengguna masuk. */
  const antar = async (query: string) => {
    const tujuan = new URL(browser).searchParams;
    s.tantangan = tujuan.get("tantangan")!;
    return fetch(`http://127.0.0.1:${tujuan.get("port")}/${query}`);
  };
  return { s, akun, buat, berkas, antar };
}

test("masuk lewat browser: token tersimpan terkunci dan dipakai sesudah aplikasi dibuka ulang", async (t) => {
  const { s, akun, buat, berkas, antar } = await siapkanAkun(t);
  assert.equal((await akun.masuk()).menunggu, true);
  assert.equal((await antar("favicon.ico")).status, 404);
  assert.match(await (await antar("?kode=sah")).text(), /Sudah masuk/);
  assert.deepEqual(akun.status(), { tersedia: true, akun: { id: "a-1", nama: "Ana" }, menunggu: false, pesan: "" });
  assert.deepEqual(s.ganti, ["a-1"]);
  await assert.rejects(antar("?kode=sah"), "port sementaranya sudah ditutup");
  assert.ok(!fs.readFileSync(berkas, "utf-8").includes(TOKEN));

  const lagi = buat();
  assert.equal(lagi.akun()!.nama, "Ana");
  assert.deepEqual(await lagi.minta("GET", "/kriteria"), { oke: true });

  s.habis = true;
  await assert.rejects(lagi.minta("GET", "/kriteria"), (e: GalatServer) => e.kode === 401);
  assert.match(lagi.status().pesan, /Masuk lagi/);
  assert.equal(lagi.akun()!.nama, "Ana", "datanya tetap terbuka");
});

test("kode yang salah atau login yang batal tidak memasukkan siapa pun", async (t) => {
  const { s, akun, antar } = await siapkanAkun(t);
  await akun.masuk();
  assert.match(await (await antar("?kode=palsu")).text(), /Belum berhasil/);
  assert.match(akun.status().pesan, /tidak berlaku/);
  await akun.masuk();
  await antar("?gagal=1");
  assert.deepEqual([akun.status().menunggu, akun.akun(), s.ganti], [false, null, []]);
});

test("keluar melupakan token; hapus akun membuang datanya hanya kalau server berhasil", async (t) => {
  const { s, akun, berkas, antar } = await siapkanAkun(t);
  const masuk = async () => (await akun.masuk(), (await antar("?kode=sah")).text());
  await masuk();
  await akun.keluar();
  assert.ok(s.minta.includes("DELETE /api/v1/akun/sesi"));
  assert.ok(!fs.existsSync(berkas));
  assert.deepEqual([akun.akun(), s.ganti, s.buang], [null, ["a-1", null], []]);

  await masuk();
  s.habis = true;
  await assert.rejects(akun.hapus());
  assert.deepEqual([akun.akun()?.id, s.buang], ["a-1", []]);
  s.habis = false;
  await akun.hapus();
  assert.deepEqual([akun.akun(), s.buang], [null, ["a-1"]]);
});

// ---- sinkronisasi dengan server tiruan di memori ----

const KRITERIA: Kriteria = { pencarian: [{ nama: "p", judul: ["x"], judul_dikecualikan: [], bentuk: ["full-time"], menerima: ["global"], umur_maksimal_hari: 30 }], abaikan_perusahaan: [] };
const LINK = [1, 2, 3].map((n) => `https://jobs.lever.co/a/${n}`);
const ID = LINK.map(kode);

function siapkanServer() {
  const s = {
    mati: false,
    kriteria: null as Kriteria | null,
    isi: new Map(ID.slice(0, 2).map((id, i) => [id, `isi ${i}`])),
    hasil: new Set(ID.slice(0, 2)),
    lamaran: new Map<string, any>(),
    diminta: [] as string[],
    saatMinta: (_: string) => {},
  };
  const minta: Minta = async (method, alamat, isi: any) => {
    s.diminta.push(`${method} ${alamat}`);
    s.saatMinta(`${method} ${alamat}`);
    await new Promise((r) => setTimeout(r, 2));
    if (s.mati) throw new GalatServer(0, "Server tidak bisa dihubungi. Periksa internet.");
    const id = alamat.split("/")[2]!;
    const jawab = (): unknown => {
      if (alamat === "/kriteria") return method === "PUT" ? ((s.kriteria = isi), { kriteria: isi }) : { kriteria: s.kriteria };
      if (alamat === "/radar") return { berjalan: false, kemajuan: "", tersimpan: 0, gagal: null, cobaLagi: null, berikutnya: "2027-01-01T00:00:00.000Z", selesai: "2026-12-31T00:00:00.000Z" };
      if (alamat === "/lowongan/isi") return isi.id.map((x: string) => ({ id: x, isi: s.isi.get(x) }));
      if (alamat === "/lowongan")
        return [...s.isi].filter(([x]) => s.hasil.has(x) || s.lamaran.has(x)).map(([x, teks]) => ({
          id: x, link: LINK[ID.indexOf(x)], sistem: "lever", perusahaan: "a", judul: "Kerja", lokasi: "Remote", bentuk: null, posting: "2026-12-30", tenggat: null, pertama: "2026-12-30", terakhir: "2026-12-31", kecocokan: null,
          sidik: createHash("md5").update(teks).digest("hex"), hasil: s.hasil.has(x) ? [{ pencarian: "p", status: "cek" }] : [], lamaran: s.lamaran.get(x) ?? null,
        }));
      if (!s.isi.has(id)) throw new GalatServer(404, "Lowongan tidak ditemukan");
      if (method === "DELETE") return void s.lamaran.delete(id);
      return s.lamaran.set(id, isi), isi;
    };
    return jawab() as any;
  };
  return { s, minta };
}
const tenang = async (k: Sinkron) => {
  // antrean di dalamnya selesai satu per satu
  for (let i = 0; i < 3; i++) await (k as unknown as { antre: Promise<void> }).antre;
};
const antrean = (db: Db) => (db.prepare("SELECT count(*) n FROM kirim").get() as { n: number }).n;

test("sinkron: daftar, isi, kriteria, dan lamaran datang dari server; isi yang sama tidak diunduh lagi", async () => {
  const { s, minta } = siapkanServer();
  s.kriteria = KRITERIA;
  s.lamaran.set(ID[1]!, { tahap: "dilamar", catatan: "dari web", dilamarPada: "2026-12-01" });
  const db = bukaDb(":memory:");
  let kini = Date.parse("2026-12-31T01:00:00Z");
  const k = new Sinkron(db, minta, () => {}, () => kini);
  k.periksa();
  assert.equal(k.status().berjalan, true);
  await tenang(k);
  assert.deepEqual(bacaKriteria(db), KRITERIA);
  assert.deepEqual(new Map(daftar(db).map((b) => [b.id, b.lamaran?.catatan])), new Map([[ID[0], undefined], [ID[1], "dari web"]]));
  assert.equal(k.status().selesai, "2026-12-31T00:00:00.000Z");
  const unduh = () => s.diminta.filter((x) => x.endsWith("/isi")).length;
  assert.equal(unduh(), 1);

  k.periksa();
  assert.equal(k.status().berjalan, false, "belum setengah jam");
  kini += 31 * 60_000;
  s.lamaran.clear();
  s.hasil.delete(ID[1]!);
  k.periksa();
  await tenang(k);
  assert.equal(unduh(), 1);
  assert.deepEqual(daftar(db).map((b) => [b.id, b.lamaran]), [[ID[0], null]]);
  assert.equal((db.prepare("SELECT count(*) n FROM lowongan").get() as any).n, 1, "yang tidak ditampilkan dibuang");
});

test("sinkron: perubahan tanpa internet dikirim begitu tersambung, dan tidak tertimpa", async () => {
  const { s, minta } = siapkanServer();
  const db = bukaDb(":memory:");
  const k = new Sinkron(db, minta, () => {});
  k.mulai();
  await tenang(k);
  const ubah = (id: string, catatan: string) => (simpanLamaran(db, id, { tahap: "dilamar", catatan }), k.lamaranBerubah(id));

  s.mati = true;
  ubah(ID[0]!, "satu");
  await tenang(k);
  assert.match(k.status().gagal!, /tidak bisa dihubungi/);
  assert.equal(antrean(db), 1);
  await assert.rejects(k.simpanKriteria(KRITERIA));
  assert.equal(bacaKriteria(db), null, "kriteria hanya berubah kalau server menerimanya");

  // tersambung lagi; selagi menarik, lamaran lain diubah
  s.mati = false;
  s.saatMinta = (x) => {
    if (x !== "GET /lowongan") return;
    s.saatMinta = () => {};
    ubah(ID[1]!, "selagi menarik");
  };
  k.periksa();
  await tenang(k);
  assert.equal(k.status().gagal, null);
  assert.equal(antrean(db), 0);
  assert.deepEqual([...s.lamaran.values()].map((l) => l.catatan), ["satu", "selagi menarik"]);
  assert.deepEqual(daftar(db).map((b) => b.lamaran!.catatan).sort(), ["satu", "selagi menarik"]);

  hapusLamaran(db, ID[0]!);
  k.lamaranBerubah(ID[0]!);
  await tenang(k);
  assert.ok(!s.lamaran.has(ID[0]!));
});

test("sinkron: lamaran untuk lowongan yang tidak dikenal server tidak hilang", async () => {
  const { minta } = siapkanServer();
  const db = bukaDb(":memory:");
  db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever','a','Lama','',1,'','2026-12-01','','','2026-12-01','2026-12-01',?)").run(LINK[2]!, ID[2]!);
  simpanLamaran(db, ID[2]!, { tahap: "interview", catatan: "penting" });
  const k = new Sinkron(db, minta, () => {});
  k.lamaranBerubah(ID[2]!);
  k.mulai();
  await tenang(k);
  assert.equal(k.status().gagal, null);
  assert.equal(daftar(db).find((b) => b.id === ID[2])!.lamaran!.catatan, "penting");
  k.periksa();
  assert.equal(k.status().berjalan, false, "tidak dicoba terus-menerus");
});

test("sinkron: pengambilan yang selesai di server langsung ditarik, yang masih berjalan hanya ditampilkan", async () => {
  const { s, minta } = siapkanServer();
  const db = bukaDb(":memory:");
  const siaran: any[] = [];
  let kini = 1e12;
  let tersambung = true;
  const sesudah: string[] = [];
  const k = new Sinkron(db, minta, (x) => siaran.push(x), () => kini, () => tersambung, 0, (karena) => sesudah.push(karena));
  const server = { berjalan: true, kemajuan: "300 dari 1400", tersimpan: 1, gagal: null, cobaLagi: null, berikutnya: null, selesai: null };
  const selesai = { ...server, berjalan: false, selesai: "2026-12-31T00:00:00.000Z" };
  const jeda = () => new Promise((r) => setTimeout(r, 30));
  k.dariServer(server);
  await jeda();
  assert.deepEqual([siaran.at(-1).server.kemajuan, siaran.at(-1).berjalan, s.diminta.length], ["300 dari 1400", false, 0]);

  const ditarik = () => s.diminta.filter((x) => x === "GET /lowongan").length;
  k.dariServer(selesai);
  k.dariServer(selesai);
  await jeda();
  await tenang(k);
  k.dariServer(selesai);
  await jeda();
  assert.equal(ditarik(), 1, "satu pengambilan ditarik sekali");

  kini += 3_600_000;
  k.periksa();
  assert.equal(k.status().berjalan, false, "selama tersambung tidak perlu sering bertanya");
  tersambung = false;
  k.periksa();
  assert.equal(k.status().berjalan, true);
  await tenang(k);
  await k.simpanKriteria(KRITERIA);
  assert.deepEqual(sesudah, ["pengambilan", "kriteria"], "menyamakan ulang tanpa pengambilan baru tidak dikabarkan");
  k.tutup();
});

test("mendengarkan server: menyambung ulang sesudah putus, dan berhenti saat ditutup", async (t) => {
  const asli = globalThis.WebSocket;
  t.after(() => (globalThis.WebSocket = asli));
  const dibuat: any[] = [];
  class Tiruan {
    static OPEN = 1;
    readyState = 1;
    onclose?: () => void;
    constructor(readonly url: string) {
      dibuat.push(this);
    }
    close() {
      this.onclose?.();
    }
  }
  globalThis.WebSocket = Tiruan as never;
  const isi = (kemajuan: string) => ({ berjalan: true, kemajuan }) as any;
  const diterima: string[] = [];
  const l = dengarServer("https://s.test", async () => isi("awal"), (s) => diterima.push(s.kemajuan), 1);
  const jeda = () => new Promise((r) => setTimeout(r, 30));
  assert.equal(dibuat[0].url, "wss://s.test/api/v1/radar/ws");
  dibuat[0].onopen();
  await jeda();
  dibuat[0].onmessage({ data: JSON.stringify({ data: isi("satu") }) });
  dibuat[0].onmessage({ data: "rusak" });
  dibuat[0].onclose();
  await jeda();
  assert.equal(dibuat.length, 2);
  dibuat[0].onmessage({ data: JSON.stringify({ data: isi("lama") }) });
  l.sambungUlang();
  assert.equal(dibuat.length, 3);
  l.tutup();
  dibuat[2].onmessage({ data: JSON.stringify({ data: isi("terlambat") }) });
  await jeda();
  assert.deepEqual([diterima, dibuat.length, l.tersambung()], [["awal", "satu"], 3, false]);
});

test("profil ditutup selagi menyamakan: tidak menulis ke database yang sudah ditutup", async () => {
  const { minta } = siapkanServer();
  const db = bukaDb(":memory:");
  const siaran: unknown[] = [];
  const k = new Sinkron(db, minta, (x) => siaran.push(x));
  k.mulai();
  siaran.length = 0;
  k.tutup();
  db.close();
  await tenang(k);
  assert.deepEqual(siaran, []);
});

test("data tanpa akun dibawa ke akun pertama, lalu dikirim; aslinya utuh", async (t) => {
  const lokal = bukaDb(":memory:");
  const tambah = lokal.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever','a','Kerja','Remote',1,'','2026-12-20','','','2026-12-20','2026-12-30',?)");
  LINK.forEach((l, i) => tambah.run(l, ID[i]!));
  lokal.exec("INSERT INTO papan VALUES('lever','a','2026-12-30','ok',3); INSERT INTO cv(satu,nama,berkas,versi,diunggah,teks) VALUES(1,'cv.pdf',x'25','v','x','TEKS')");
  lokal.prepare("INSERT INTO lamaran VALUES(?,'dilamar','lokal','2026-12-02')").run(ID[0]!);
  tulisKriteria(lokal, KRITERIA);
  setelan.tulis(lokal, "radar_selesai", "1");
  setelan.tulis(lokal, "kunci_claude", "terkunci");

  const berkas = path.join(folder(t), "rolecub.db");
  bawaData(lokal, berkas);
  const db = bukaDb(berkas);
  assert.equal((db.prepare("SELECT teks FROM cv").get() as any).teks, "TEKS");
  assert.deepEqual([setelan.baca(db, "kunci_claude"), setelan.baca(db, "radar_selesai")], ["terkunci", null]);
  assert.equal((db.prepare("SELECT count(*) n FROM lowongan").get() as any).n, 1);
  assert.equal((lokal.prepare("SELECT count(*) n FROM lowongan").get() as any).n, 3);
  assert.equal(antrean(lokal), 0);

  const { s, minta } = siapkanServer();
  const k = new Sinkron(db, minta, () => {});
  k.mulai();
  await tenang(k);
  assert.deepEqual(s.kriteria, KRITERIA);
  assert.deepEqual({ ...s.lamaran.get(ID[0]!) }, { tahap: "dilamar", catatan: "lokal", dilamarPada: "2026-12-02" });

  // akun yang sudah punya kriteria tidak ditimpa bawaan laptop
  const lain: Pengguna = { id: "b", nama: "B" };
  const berkas2 = path.join(path.dirname(berkas), `${lain.id}.db`);
  bawaData(lokal, berkas2);
  const db2 = bukaDb(berkas2);
  const milikServer = { ...KRITERIA, abaikan_perusahaan: ["server"] };
  s.kriteria = milikServer;
  const k2 = new Sinkron(db2, minta, () => {});
  k2.mulai();
  await tenang(k2);
  assert.deepEqual([s.kriteria, bacaKriteria(db2)], [milikServer, milikServer]);
  // Windows tidak bisa menghapus foldernya selagi database terbuka
  db.close();
  db2.close();
});
