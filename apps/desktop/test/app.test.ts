import assert from "node:assert/strict";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { hariIni, SALDO_HABIS } from "@rolecub/core";
import { Ai } from "../src/ai/ai";
import { pasangkan } from "../src/ai/claude";
import { alamatFormulir, uraikan } from "../src/ai/formulir";
import { buatApp } from "../src/app";
import { bukaDb, type Db, kode } from "../src/db";
import { Gmail } from "../src/gmail/gmail";
import { susunIsian } from "../src/isian";
import { Radar } from "../src/radar/radar";

const KUNCI = `sk-ant-uji-${"x".repeat(30)}WXYZ`;
const KONTAK = { depan: "Uji", belakang: "Coba", email: "uji@x.test", telepon: "+62811", kota: "Bandung", negara: "Indonesia", linkedin: "", situs: "" };
const PDF = Buffer.from("%PDF-1.4 satu").toString("base64");
const PDF2 = Buffer.from("%PDF-1.4 dua").toString("base64");

/** Claude tiruan: mencatat semua permintaan. */
const tiruan = { badan: [] as any[], header: [] as any[], tolak: false, saldoHabis: false, kriteria: {} as object };
const claude = createServer((req, res) => {
  let isi = "";
  req.on("data", (d) => (isi += d));
  req.on("end", () => {
    tiruan.header.push(req.headers);
    const kirim = (status: number, data: unknown) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(data)));
    if (tiruan.tolak) return kirim(401, { type: "error", error: { type: "authentication_error", message: "x" } });
    if (req.method === "GET") return kirim(200, { type: "model", id: "claude-opus-5-6", display_name: "x", created_at: "2026-01-01T00:00:00Z" });
    if (tiruan.saldoHabis) return kirim(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } });
    const badan = JSON.parse(isi);
    tiruan.badan.push(badan);
    const teks = badan.messages[0].content.at(-1).text as string;
    const jawab = badan.messages[0].content[0].type === "document" ? { teks: "ISI CV DIBACA", kontak: KONTAK } : teks.includes("Susun kriteria") ? tiruan.kriteria : teks.includes("Tulis email follow up") ? { perihal: "Follow up", isi: "Halo, Uji" } : teks.includes("Nilai seberapa") ? { skor: 81, ringkas: "Cocok.", kuat: ["a"], kurang: [] } : { surat: "Halo", jawaban: [] };
    setTimeout(() => kirim(200, { id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text: JSON.stringify(jawab) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), 30);
  });
});
before(async () => {
  await new Promise<void>((r) => claude.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(claude.address() as any).port}`;
});
after(() => claude.close());

const LINK = ["https://jobs.lever.co/a/1", "https://jobs.lever.co/a/2", "https://jobs.lever.co/a/3"];
const ID = LINK.map(kode);
function siapkan() {
  Object.assign(tiruan, { badan: [], header: [], tolak: false, saldoHabis: false });
  const db: Db = bukaDb(":memory:");
  for (const [i, link] of LINK.entries()) {
    db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever','a',?,'Remote',1,'','2026-12-20','','isi','2026-12-30','2026-12-30',?)").run(link, `Kerja ${i}`, ID[i]!);
    db.prepare("INSERT INTO hasil VALUES(?,'engineer','cek')").run(ID[i]!);
  }
  const siaran: any[] = [];
  const balik = (b: Buffer) => Buffer.from(b).reverse();
  const brankas = { kunci: async (t: string) => balik(Buffer.from(t)), buka: async (b: Buffer) => balik(b).toString() };
  const ai = new Ai(db, brankas, (s) => siaran.push(s));
  const gmail = new Gmail({ klien: null, db, brankas, bukaBrowser: async () => {}, siarkan: () => {} });
  const radar = new Radar(db, () => () => {}, () => {});
  const kiriman: unknown[] = [];
  const app = buatApp({ db, sumber: radar, ai, mcp: { atur: () => assert.fail(), tampilkan: () => assert.fail(), pilihJalur: () => assert.fail(), minta: () => assert.fail(), batal: () => assert.fail() }, lamar: { status: () => null, buka: async () => {}, isiUlang: async () => {}, tutup: () => {} }, gmail, akun: { minta: async (...isi: unknown[]) => (kiriman.push(isi), { daftar: [] }) } as never, pembaruan: { status: () => ({ versi: "0.0.0", bisa: false, mengunduh: null, siap: null }), cek: () => assert.fail(), pasang: () => assert.fail() } });
  const minta = async (method: string, alamat: string, isi?: unknown) => {
    const res = await app.request(`/api/v1${alamat}`, { method, body: isi === undefined ? undefined : JSON.stringify(isi), headers: { "content-type": "application/json" } });
    const teks = await res.text();
    return { status: res.status, teks, data: teks ? JSON.parse(teks) : null };
  };
  const tunggu = async (syarat: () => boolean) => {
    for (let i = 0; i < 200 && !syarat(); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(syarat(), "terlalu lama");
  };
  const tenang = () => tunggu(() => { const s = ai.status(); return !s.membaca && !s.menilai.length && !s.menyusun.length && !s.menyusul.length; });
  return { db, ai, minta, siaran, tenang, kiriman };
}
const baca = () => tiruan.badan.filter((b) => b.messages[0].content[0].type === "document").length;

test("API key: diperiksa dulu, disimpan terkunci, dan tidak pernah dikirim balik", async () => {
  const s = siapkan();
  assert.equal((await s.minta("PUT", "/ai/kunci", { kunci: "bukan key" })).status, 400);
  tiruan.tolak = true;
  const ditolak = await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  assert.equal(ditolak.status, 400);
  assert.match(ditolak.data.error.message, /ditolak/);
  assert.equal((await s.minta("GET", "/ai")).data.siap, false);

  tiruan.tolak = false;
  const pasang = await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  assert.equal(pasang.data.kunci, "••••WXYZ");
  const semua = pasang.teks + (await s.minta("GET", "/ai")).teks + JSON.stringify(s.siaran) + JSON.stringify(s.db.prepare("SELECT * FROM setelan").all());
  assert.ok(!semua.includes(KUNCI.slice(0, 20)));
  await s.minta("DELETE", "/ai/kunci");
  assert.equal(s.db.prepare("SELECT 1 FROM setelan WHERE kunci LIKE 'kunci%'").get(), undefined);
});

test("CV dibaca sekali saja; penilaian dan draf memakai teksnya", async () => {
  const s = siapkan();
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  // diminta selagi CV masih dibaca
  await s.minta("POST", "/ai/nilai", { lowongan: ID });
  await s.minta("POST", `/ai/draf/${ID[0]}`);
  await s.minta("POST", `/ai/draf/${ID[0]}`);
  await s.tenang();
  assert.equal(baca(), 1);
  const lain = tiruan.badan.filter((b) => b.messages[0].content[0].type !== "document");
  assert.equal(lain.length, 4, "tiga nilai dan satu draf, klik ganda tidak dihitung");
  for (const b of lain) {
    assert.ok(!JSON.stringify(b).includes(PDF));
    assert.match(b.messages[0].content[0].text, /ISI CV DIBACA/);
  }
  const daftar = (await s.minta("GET", "/lowongan")).data;
  assert.ok(daftar.every((l: any) => l.kecocokan.skor === 81 && !l.kecocokan.usang));
  assert.equal((await s.minta("GET", `/ai/draf/${ID[0]}`)).data.draf.surat, "Halo");

  // berkas yang sama diunggah lagi, dan yang sudah dinilai diminta lagi: tidak ada panggilan baru
  const n = tiruan.badan.length;
  await s.minta("PUT", "/ai/cv", { nama: "cv lagi.pdf", berkas: PDF });
  await s.minta("POST", "/ai/nilai", { lowongan: ID });
  await s.tenang();
  assert.equal(tiruan.badan.length, n);

  // teks yang dibetulkan pengguna yang dipakai
  await s.minta("PUT", "/ai/fakta", { fakta: "Gaji 1000", teks: "TEKS DIBETULKAN" });
  await s.minta("POST", `/ai/draf/${ID[1]}`);
  await s.tenang();
  assert.match(tiruan.badan.at(-1).messages[0].content[0].text, /TEKS DIBETULKAN[\s\S]*Gaji 1000/);

  // CV baru dibaca sekali, dan nilai lama ditandai usang
  await s.minta("PUT", "/ai/cv", { nama: "baru.pdf", berkas: PDF2 });
  await s.tenang();
  assert.equal(baca(), 2);
  assert.ok((await s.minta("GET", "/lowongan")).data.every((l: any) => l.kecocokan.usang));
  assert.equal(s.ai.status().cv!.fakta, "Gaji 1000");
});

test("model bisa dipilih, harganya ditaksir tanpa memanggil Claude, dan pemakaian dicatat", async () => {
  const s = siapkan();
  assert.equal((await s.minta("POST", "/ai/hitung", { lowongan: ID })).status, 409, "belum ada key");
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  await s.tenang();
  assert.equal(tiruan.badan.at(-1).model, "claude-opus-5-6");
  assert.equal((await s.minta("PUT", "/ai/model", { nilai: "gpt" })).status, 400);

  const n = tiruan.badan.length;
  const taksir = async (lowongan: string[]) => (await s.minta("POST", "/ai/hitung", { lowongan })).data;
  const satu = await taksir([ID[0]!, ID[0]!, "tidak-ada"]);
  const tiga = await taksir(ID);
  assert.equal(satu.jumlah, 1);
  assert.equal(tiga.masuk, satu.masuk * 3);
  assert.equal(tiga.keluar["claude-haiku-5-5"], 3000);
  assert.equal(tiruan.badan.length, n);

  // Haiku tidak menerima model cadangan
  await s.minta("POST", "/ai/nilai", { lowongan: [ID[0]] });
  await s.minta("PUT", "/ai/model", { nilai: "claude-sonnet-5-6" });
  await s.tenang();
  assert.equal(tiruan.badan.at(-1).model, "claude-haiku-5-5", "model saat ditekan yang dipakai");
  assert.ok(!("fallbacks" in tiruan.badan.at(-1)));
  assert.ok(!String(tiruan.header.at(-1)["anthropic-beta"] ?? "").includes("fallback"));
  await s.minta("POST", "/ai/nilai", { lowongan: [ID[1]] });
  await s.tenang();
  assert.equal(tiruan.badan.at(-1).model, "claude-sonnet-5-6");
  assert.equal(tiruan.badan.at(-1).fallbacks, "default");

  // satu token masuk dan keluar tiap panggilan: Opus 24, Haiku 0,6, Sonnet 12
  assert.ok(Math.abs(s.ai.status().terpakai - 36.6e-6) < 1e-12);
  const sisa = await taksir(ID);
  assert.deepEqual([sisa.jumlah, sisa.keluar["claude-haiku-5-5"], sisa.keluar["claude-opus-5-6"]], [1, 1, 1000], "yang sudah dinilai dilewati, rata-rata nyata dipakai");
});

test("kriteria diusulkan dari permintaan dan CV, dirapikan, dan tidak tersimpan sendiri", async () => {
  const s = siapkan();
  const sekarang = { nama: "", judul: ["full stack"], judul_dikecualikan: [], bentuk: ["full-time"], menerima: ["asia"], umur_maksimal_hari: null };
  const minta = (permintaan: string) => s.minta("POST", "/ai/kriteria", { permintaan, sekarang });
  assert.equal((await minta("backend")).status, 409, "belum ada key");
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  assert.equal((await minta(" ")).status, 400, "tanpa permintaan dan tanpa CV");
  assert.equal(tiruan.badan.length, 0);

  tiruan.kriteria = { nama: " Back  end ", judul: ["Backend", "backend ", "Node, Go", ""], judul_dikecualikan: ["Junior", "backend"], menerima: ["Asia"], bentuk: ["kontrak", "full-time"], umur_maksimal_hari: 400 };
  const usul = await minta("backend Go");
  assert.deepEqual(usul.data, { nama: "Back end", judul: ["backend", "node go"], judul_dikecualikan: ["junior"], bentuk: ["full-time", "kontrak"], menerima: ["asia"], umur_maksimal_hari: 60 });
  assert.match(tiruan.badan.at(-1).messages[0].content.at(-1).text, /full stack[\s\S]*backend Go/);
  assert.equal((await s.minta("GET", "/kriteria")).data.kriteria, null);
  assert.equal((await s.minta("PUT", "/kriteria", { pencarian: [usul.data], abaikan_perusahaan: [] })).status, 200);

  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  assert.equal((await minta("")).status, 200);
  assert.equal(baca(), 1);
  assert.match(tiruan.badan.at(-1).messages[0].content[0].text, /ISI CV DIBACA/);
  tiruan.kriteria = { ...tiruan.kriteria, judul: [] };
  assert.equal((await minta("x")).status, 503);
});

test("sumber lowongan diteruskan ke server atas nama akunnya", async () => {
  const s = siapkan();
  assert.deepEqual((await s.minta("GET", "/sumber")).data, { daftar: [] });
  await s.minta("POST", "/sumber", { link: "https://jobs.lever.co/a" });
  await s.minta("POST", "/sumber/hapus", { sistem: "lever", papan: "a" });
  assert.equal((await s.minta("POST", "/sumber", {})).status, 400);
  assert.deepEqual(s.kiriman, [["GET", "/sumber"], ["POST", "/sumber", { link: "https://jobs.lever.co/a" }], ["POST", "/sumber/hapus", { sistem: "lever", papan: "a" }]]);
});

test("gagal membaca CV terlihat, dan tidak diulang sendiri", async () => {
  const s = siapkan();
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  tiruan.tolak = true;
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  await s.tenang();
  assert.deepEqual(s.ai.status().gagal.map((g) => g.jenis), ["cv"]);
  assert.equal(tiruan.header.length, 2);
  tiruan.tolak = false;
  await s.minta("POST", "/ai/nilai", { lowongan: [ID[0]] });
  await s.tenang();
  assert.deepEqual(s.ai.status().gagal, []);
});

test("saldo API habis: dijelaskan, dan CV dibaca lagi sesudah diisi", async () => {
  const s = siapkan();
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  tiruan.saldoHabis = true;
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  await s.tenang();
  assert.deepEqual(s.ai.status().gagal, [{ jenis: "cv", id: "", pesan: SALDO_HABIS }]);
  await s.minta("POST", "/ai/nilai", { lowongan: [ID[0]] });
  await s.tenang();
  assert.equal(s.ai.status().gagal.find((g) => g.jenis === "nilai")?.pesan, SALDO_HABIS);
  tiruan.saldoHabis = false;
  await s.minta("POST", "/ai/nilai", { lowongan: [ID[0]] });
  await s.tenang();
  assert.deepEqual(s.ai.status().gagal, []);
});

test("tanpa key atau CV: ditolak dengan alasan", async () => {
  const s = siapkan();
  assert.equal((await s.minta("POST", "/ai/nilai", { lowongan: ID })).status, 409);
  assert.equal((await s.minta("PUT", "/ai/cv", { nama: "a.txt", berkas: "aGFsbw==" })).status, 400);
  assert.equal((await s.minta("PUT", "/ai/cv", { nama: "a.pdf", berkas: PDF })).status, 200);
  assert.equal(tiruan.header.length, 0, "tanpa key tidak ada yang dikirim");
});

test("lamaran: disimpan, bertanggal, dan bertahan walau hasil berganti", async () => {
  const s = siapkan();
  assert.ok((await s.minta("PUT", `/lamaran/${ID[0]}`, { tahap: "dilamar", catatan: " a " })).data.dilamarPada);
  s.db.exec("DELETE FROM hasil");
  const daftar = (await s.minta("GET", "/lowongan")).data;
  assert.deepEqual(daftar.map((l: any) => [l.id, l.lamaran.catatan]), [[ID[0], "a"]]);
  assert.equal((await s.minta("PUT", "/lamaran/takada", { tahap: "dilamar" })).status, 404);
  assert.equal((await s.minta("PUT", `/lamaran/${ID[0]}`, { tahap: "ngawur" })).status, 400);
  assert.equal((await s.minta("DELETE", `/lamaran/${ID[0]}`)).status, 204);
  assert.equal((await s.minta("GET", "/lowongan")).data.length, 0);
});

test("berkas data milik pengambil Python bisa langsung dibuka", () => {
  const berkas = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-uji-")), "rolecub.db");
  const lama = new DatabaseSync(berkas);
  lama.exec(`CREATE TABLE papan(sistem TEXT, papan TEXT, hari TEXT, status TEXT, jumlah INT, PRIMARY KEY(sistem, papan));
    CREATE TABLE lowongan(link TEXT PRIMARY KEY, sistem TEXT, papan TEXT, judul TEXT, lokasi TEXT, remote INT, bentuk TEXT, posting TEXT, tenggat TEXT, isi TEXT, pertama TEXT, terakhir TEXT);
    INSERT INTO lowongan(link, judul) VALUES('https://a.test/1','A')`);
  lama.close();
  bukaDb(berkas).close();
  const db = bukaDb(berkas);
  assert.equal((db.prepare("SELECT id FROM lowongan").get() as any).id, kode("https://a.test/1"));
  db.close();
  fs.rmSync(path.dirname(berkas), { recursive: true });
});

test("formulir: pertanyaan, alamat, dan isian", () => {
  const p = uraikan({ questions: [{ label: "Resume", fields: [{ name: "resume", type: "input_file" }] }, { label: "Negara ", required: true, fields: [{ name: "question_1", type: "multi_value_single_select", values: [{ label: "Ya" }, { label: "Tidak" }] }] }] });
  assert.deepEqual(p, [{ label: "Negara", wajib: true, pilihan: ["Ya", "Tidak"], banyak: false, kolom: "question_1" }]);
  assert.equal(pasangkan(p[0]!, { isi: "Mungkin", tanya: "" }).isi, "");
  assert.equal(pasangkan(p[0]!, { isi: "Ya", tanya: "" }).isi, "Ya");
  assert.equal(alamatFormulir({ sistem: "greenhouse", papan: "acme", link: "https://acme.test/karier?gh_jid=12" }), "https://job-boards.greenhouse.io/embed/job_app?for=acme&token=12");
  assert.equal(alamatFormulir({ sistem: "lever", papan: "a", link: "https://jobs.lever.co/a/1?x=1" }), "https://jobs.lever.co/a/1/apply");
  assert.equal(alamatFormulir({ sistem: "ashby", papan: "a", link: "https://jobs.ashbyhq.com/a/1" }), "https://jobs.ashbyhq.com/a/1/application");
  assert.equal(alamatFormulir({ sistem: "workable", papan: "a", link: "https://apply.workable.com/j/1" }), "https://apply.workable.com/j/1/apply");
  assert.equal(alamatFormulir({ sistem: "recruitee", papan: "a", link: "https://a.recruitee.com/o/x" }), "https://a.recruitee.com/o/x/c/new");
  const isian = susunIsian({ surat: "S", jawaban: [{ ...p[0]!, isi: "Ya", tanya: "" }, { ...p[0]!, kolom: "question_2", isi: "", tanya: "?" }], formulir: true, usang: false }, KONTAK);
  assert.deepEqual(isian[0], { kolom: ["question_1"], isi: ["Ya"] });
  assert.ok(!JSON.stringify(isian).includes("question_2") && !JSON.stringify(isian).includes("LinkedIn"));
  assert.deepEqual(isian.at(-1), { kolom: ["cover_letter_text", "comments", "cover_letter"], isi: ["S"] });
});

test("kriteria: ditolak kalau keliru, dan langsung menyaring ulang yang sudah terambil", async () => {
  const s = siapkan();
  const isi = (judul: string, ubah = {}) => ({ pencarian: [{ nama: "p", judul: [judul], judul_dikecualikan: [], bentuk: ["full-time"], menerima: ["global"], umur_maksimal_hari: 60 }], abaikan_perusahaan: [], ...ubah });
  assert.deepEqual((await s.minta("GET", "/kriteria")).data, { kriteria: null });
  assert.equal((await s.minta("POST", "/radar")).status, 409, "belum ada kriteria");
  const keliru = await s.minta("PUT", "/kriteria", { ...isi("x"), pencarian: [] });
  assert.equal(keliru.status, 400);
  assert.match(keliru.data.error.message, /Belum ada pencarian/);
  // tanggalnya mengikuti hari ini, supaya tes ini tidak kedaluwarsa
  s.db.prepare("UPDATE lowongan SET posting=?1, terakhir=?1").run(hariIni());
  assert.equal((await s.minta("PUT", "/kriteria", isi("kerja 1"))).data.kriteria.pencarian[0].nama, "p");
  assert.deepEqual((await s.minta("GET", "/lowongan")).data.map((l: any) => [l.id, l.hasil]), [[ID[1], [{ pencarian: "p", status: "cek" }]]]);
  await s.minta("PUT", "/kriteria", isi("kerja", { abaikan_perusahaan: ["A"] }));
  assert.equal((await s.minta("GET", "/lowongan")).data.length, 0);
});

test("akun berganti: yang sedang dinilai tetap tersimpan, yang menunggu dibatalkan, tanpa siaran", async () => {
  const s = siapkan();
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  await s.tenang();
  await s.minta("POST", "/ai/nilai", { lowongan: ID });
  s.siaran.length = 0;
  await s.ai.tutup();
  assert.equal((s.db.prepare("SELECT count(*) n FROM kecocokan").get() as any).n, 2);
  s.db.close();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(s.siaran.length, 0);
});

test("follow up: memakai email yang tersimpan, bisa disunting, dan hilang saat berhenti dilacak", async () => {
  const s = siapkan();
  await s.minta("PUT", "/ai/kunci", { kunci: KUNCI });
  await s.minta("PUT", "/ai/cv", { nama: "cv.pdf", berkas: PDF });
  await s.minta("PUT", `/lamaran/${ID[0]}`, { tahap: "dilamar" });
  s.db.prepare("INSERT INTO email VALUES(?,'e1','u1','2026-12-21T01:00:00.000Z',1,'Rina <rina@a.test>','rina@a.test','Lamaranmu','Kami baca minggu depan','lain',0)").run(ID[0]!);
  await s.minta("POST", `/ai/susulan/${ID[0]}`);
  await s.tenang();
  const kiriman = tiruan.badan.at(-1).messages[0].content[1].text;
  assert.match(kiriman, /Kami baca minggu depan/);
  const { susulan, balas } = (await s.minta("GET", `/gmail/email/${ID[0]}`)).data;
  assert.equal(susulan.isi, "Halo, Uji");
  assert.equal(balas.kepada, "rina@a.test");
  assert.equal((await s.minta("PUT", `/ai/susulan/${ID[0]}`, { perihal: "P", isi: "Suntingan" })).status, 204);
  assert.deepEqual((await s.minta("GET", `/gmail/email/${ID[0]}`)).data.susulan, { perihal: "P", isi: "Suntingan", versi: susulan.versi });
  await s.minta("DELETE", `/lamaran/${ID[0]}`);
  assert.deepEqual((await s.minta("GET", `/gmail/email/${ID[0]}`)).data, { kata: "a", email: [], susulan: null, balas: null });
});
