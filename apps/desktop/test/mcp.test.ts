import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { hariIni } from "@rolecub/core";
import { build } from "esbuild";
import { Ai } from "../src/ai/ai";
import { hapusLamaran, simpanLamaran } from "../src/lowongan";
import { bukaDb, kode } from "../src/db";
import { buatApp } from "../src/app";
import { bacaKriteria, terapkanKriteria } from "../src/radar/kriteria";
import { BERKAS_JALUR } from "../src/mcp/jalur";
import { ClaudeDesktop, pilihPeluncur } from "../src/mcp/claude-desktop";
import { Mcp } from "../src/mcp/mcp";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-mcp-"));
const jembatan = path.join(data, "jembatan.cjs");
const siap = build({ entryPoints: [path.join(import.meta.dirname, "../src/mcp/jembatan.ts")], bundle: true, platform: "node", format: "cjs", outfile: jembatan });
const beres: (() => unknown)[] = [];
after(async () => {
  for (const b of beres) await b();
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 });
});

/** PDF satu halaman berisi satu baris teks. */
function pdf(teks: string) {
  const isi = `BT /F1 12 Tf 20 100 Td (${teks}) Tj ET`;
  const objek = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${isi.length}>>stream\n${isi}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let hasil = "%PDF-1.4\n";
  const letak = objek.map((o, i) => { const n = hasil.length; hasil += `${i + 1} 0 obj${o}endobj\n`; return n; });
  const xref = hasil.length;
  return Buffer.from(`${hasil}xref\n0 6\n0000000000 65535 f \n${letak.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
}
const KONTAK = { depan: "Uji", belakang: "Coba", email: "uji@x.test", telepon: "", kota: "", negara: "", linkedin: "", situs: "" };
const LINK = ["https://job-boards.greenhouse.io/a/jobs/1", "https://jobs.lever.co/a/2"];
const ID = LINK.map(kode);
const tunggu = () => new Promise((r) => setTimeout(r, 50));

test("aplikasi Claude: membaca CV dan lowongan, lalu menyimpan nilai dan draf", async () => {
  await siap;
  const asli = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ questions: [{ label: "Izin kerja?", required: true, fields: [{ name: "q1", type: "multi_value_single_select", values: [{ label: "Ya" }, { label: "Tidak" }] }] }] })) as typeof fetch;
  beres.push(() => void (globalThis.fetch = asli));
  const db = bukaDb(":memory:");
  LINK.forEach((link, i) => {
    db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,?,'a',?,'Remote',1,'','2026-12-20','','ISI LOWONGAN','2026-12-30','2026-12-30',?)").run(link, i ? "lever" : "greenhouse", `Kerja ${i}`, ID[i]!);
    db.prepare("INSERT INTO hasil VALUES(?,'engineer','cek')").run(ID[i]!);
  });
  const siaran: any[] = [];
  const ai = new Ai(db, { kunci: async () => assert.fail(), buka: async () => assert.fail() }, (s) => siaran.push(s));
  let lamar: any = null;
  const formulir = { status: () => lamar, buka: async (id: string) => void (lamar = { id, judul: "Kerja 0", perusahaan: "a", keadaan: "siap", terisi: 3, kosong: ["Gaji"], pesan: "" }) };
  const claude: string[] = [];
  let berjalan = false;
  const berubah: string[] = [];
  const sumber = { status: () => ({ berjalan, gagal: null }) as never, mulai: () => ((berjalan = true), setTimeout(() => (berjalan = false), 50), null as never), lamaranBerubah: (id: string) => void berubah.push(id) };
  const tautan: string[] = [];
  const buat = () => new Mcp({ db, ai, sumber, data, pasangan: () => "x", tampilkan: () => {}, bukaTautan: async (a) => void tautan.push(new URL(a).searchParams.get("q")!), claude: { daftarkan: () => (claude.push("daftar"), true), hapus: () => void claude.push("hapus") }, formulir });
  let mcp = buat();
  beres.push(() => mcp.tutup());

  const klien = new Client({ name: "uji", version: "1" });
  await klien.connect(new StdioClientTransport({ command: process.execPath, args: [jembatan], env: { ...(process.env as Record<string, string>), ROLECUB_DATA: data } }));
  beres.push(() => klien.close());
  const panggil = async (name: string, isi: object = {}) => {
    const h = (await klien.callTool({ name, arguments: { ...isi } })) as any;
    return { galat: !!h.isError, teks: h.content[0].text as string };
  };

  // mati sampai dinyalakan, tetapi alatnya tetap dikenali
  assert.equal(fs.existsSync(path.join(data, BERKAS_JALUR)), false);
  const alat = (await klien.listTools()).tools;
  assert.deepEqual(alat.map((a) => a.name), ["baca_cv", "simpan_isi_cv", "daftar_lowongan", "baca_lowongan", "simpan_nilai", "simpan_draf", "simpan_surat", "atur_tahap", "ambil_lowongan", "buka_formulir", "baca_kriteria", "usulkan_kriteria"]);
  assert.match(klien.getInstructions()!, /dikirim sendiri oleh pengguna/);
  assert.match((await panggil("baca_cv")).teks, /belum terbuka/);

  assert.equal(mcp.atur(true).sambungan.aktif, true);
  assert.deepEqual((await klien.listTools()).tools, alat);
  assert.match((await panggil("baca_cv")).teks, /Belum ada CV/);

  ai.simpanCv("cv.pdf", pdf("Pengalaman React"));
  const mentah = await panggil("baca_cv");
  assert.match(mentah.teks, /Pengalaman React[\s\S]*simpan_isi_cv/);
  const versi_cv = mentah.teks.match(/versi_cv: (\w+)/)![1]!;
  assert.equal((await panggil("simpan_isi_cv", { versi_cv: "lama", teks: "x", kontak: KONTAK })).galat, true);
  assert.equal((await panggil("simpan_isi_cv", { versi_cv, teks: "CV RAPI", kontak: KONTAK })).galat, false);
  assert.match((await panggil("simpan_isi_cv", { versi_cv, teks: "LAIN", kontak: KONTAK })).teks, /sudah tersimpan/);
  const rapi = (await panggil("baca_cv")).teks;
  assert.match(rapi, /CV RAPI/);
  assert.doesNotMatch(rapi, /simpan_isi_cv/);
  assert.equal(ai.kontak()!.depan, "Uji");

  assert.match((await panggil("daftar_lowongan")).teks, /^2 lowongan/);
  assert.match((await panggil("daftar_lowongan", { saringan: "disimpan" })).teks, /^0 lowongan/);
  assert.match((await panggil("daftar_lowongan", { cari: "kerja 1" })).teks, /^1 lowongan/);

  // yang disisihkan pengguna tidak ditawarkan, dan Claude tidak bisa menyisihkan
  simpanLamaran(db, ID[1]!, { tahap: "dilewati", catatan: "" });
  assert.match((await panggil("daftar_lowongan", { saringan: "semua" })).teks, /^1 lowongan/);
  assert.equal((await panggil("atur_tahap", { perubahan: [{ id: ID[0], tahap: "dilewati" }] })).galat, true);
  hapusLamaran(db, ID[1]!);

  const nilai = (id: string, skor = 81.6) => ({ id, skor, ringkas: "Cocok.", kuat: ["a"], kurang: [] });
  const campur = await panggil("simpan_nilai", { versi_cv, nilai: [nilai(ID[0]!), nilai("asing")] });
  assert.match(campur.teks, /Tidak ada yang disimpan/);
  assert.match((await panggil("daftar_lowongan")).teks, /^2 lowongan/);
  const sebelum = siaran.at(-1).sambungan.berubah;
  assert.equal((await panggil("simpan_nilai", { versi_cv, nilai: [nilai(ID[0]!)] })).galat, false);
  assert.equal(siaran.at(-1).sambungan.berubah, sebelum + 1);
  assert.ok(siaran.at(-1).sambungan.terakhir);
  assert.equal((db.prepare("SELECT skor FROM kecocokan WHERE id=?").get(ID[0]!) as any).skor, 82);
  assert.match((await panggil("daftar_lowongan")).teks, /^1 lowongan/);

  // draf: harus dibaca dulu, pilihannya harus persis, dan yang sudah ada tidak tertimpa diam-diam
  const draf = { versi_cv, id: ID[0]!, surat: "Halo", jawaban: [{ nomor: 1, isi: "Mungkin", tanya: "" }] };
  assert.match((await panggil("simpan_draf", draf)).teks, /baca_lowongan/);
  const isi = (await panggil("baca_lowongan", { id: ID })).teks;
  assert.match(isi, /ISI LOWONGAN/);
  assert.match(isi, /"nomor":1,"label":"Izin kerja\?"/);
  assert.match(isi, /tidak bisa dibaca/);
  const simpan = await panggil("simpan_draf", draf);
  assert.match(simpan.teks, /belum dikirim[\s\S]*Izin kerja\?/);
  assert.equal(ai.draf(ID[0]!)!.jawaban[0]!.isi, "");
  assert.match((await panggil("simpan_draf", draf)).teks, /Sudah ada draf/);
  assert.equal((await panggil("simpan_draf", { ...draf, ganti: true, jawaban: [{ nomor: 1, isi: "Ya", tanya: "" }] })).galat, false);
  assert.equal(ai.draf(ID[0]!)!.jawaban[0]!.isi, "Ya");
  assert.ok(ai.status().sambungan.draf[ID[0]!]);

  // formulir dibuka tanpa dikirim, dan yang sedang diisi tidak tergusur
  assert.match((await panggil("buka_formulir", { id: ID[0]! })).teks, /3 kolom terisi[\s\S]*belum dikirim[\s\S]*Gaji/);
  assert.match((await panggil("buka_formulir", { id: ID[1]! })).teks, /masih terbuka/);
  lamar = { ...lamar, keadaan: "terkirim" };
  assert.equal((await panggil("buka_formulir", { id: ID[1]! })).galat, false);

  // tombol di Rolecub: perintahnya siap kirim, dan kemajuannya mengikuti nilai yang tersimpan
  await assert.rejects(mcp.minta({ jenis: "nilai", lowongan: ["asing"] }), /tidak ditemukan/);
  assert.deepEqual((await mcp.minta({ jenis: "nilai", lowongan: ID })).sambungan.diminta, { jumlah: 2, sisa: 1 });
  assert.match(tautan.at(-1)!, /^Nilai 2 lowongan yang kuminta/);
  assert.match((await panggil("daftar_lowongan", { saringan: "diminta" })).teks, new RegExp(`^1 lowongan[\\s\\S]*${ID[1]}`));
  await panggil("simpan_nilai", { versi_cv, nilai: [nilai(ID[1]!, 95)] });
  assert.equal(ai.status().sambungan.diminta, null);
  const urut = (await panggil("daftar_lowongan", { saringan: "sudah_dinilai" })).teks;
  assert.ok(urut.indexOf(ID[1]!) < urut.indexOf(ID[0]!));
  await mcp.minta({ jenis: "lamar", id: ID[0]! });
  assert.match(tautan.at(-1)!, /boleh diganti/);
  assert.doesNotMatch(tautan.at(-1)!, /Kerja 0/);
  await mcp.minta({ jenis: "surat", id: ID[0]!, gaya: "singkat" });
  assert.match(tautan.at(-1)!, /lebih singkat/);
  await assert.rejects(mcp.minta({ jenis: "surat", id: ID[1]!, gaya: "formal" }), /Belum ada surat/);
  assert.equal((await panggil("simpan_surat", { id: ID[0]!, surat: "Pendek" })).galat, false);
  assert.deepEqual([ai.draf(ID[0]!)!.surat, ai.draf(ID[0]!)!.jawaban[0]!.isi], ["Pendek", "Ya"]);
  assert.equal((await panggil("simpan_surat", { id: ID[1]!, surat: "x" })).galat, true);
  // rutinitas harian: ambil, nilai, beri bintang, dan draf, dengan hitungan yang tidak berganda
  assert.deepEqual((await mcp.minta({ jenis: "rutin" })).sambungan.rutin, { dinilai: 0, dibintangi: 0, draf: 0 });
  assert.match(tautan.at(-1)!, /paling banyak 20[\s\S]*paling banyak 3[\s\S]*Jangan buka formulirnya/);
  assert.match((await panggil("ambil_lowongan")).teks, /sudah diperbarui\. 0 belum dinilai/);
  for (let i = 0; i < 2; i++) await panggil("simpan_nilai", { versi_cv, nilai: [nilai(ID[1]!, 95)] });
  db.prepare("INSERT INTO lamaran VALUES(?,'dilamar','catatanku','2026-12-31')").run(ID[0]!);
  assert.match((await panggil("atur_tahap", { perubahan: [{ id: ID[1], tahap: "disimpan" }, { id: ID[0], tahap: "disimpan" }] })).teks, /Tidak ada yang diubah/);
  assert.deepEqual(berubah, []);
  assert.equal((await panggil("atur_tahap", { perubahan: [{ id: ID[1], tahap: "disimpan" }, { id: ID[0], tahap: "interview" }] })).galat, false);
  assert.deepEqual(berubah, [ID[1], ID[0]]);
  assert.deepEqual({ ...(db.prepare("SELECT tahap, catatan, dilamar_pada FROM lamaran WHERE id=?").get(ID[0]!) as object) }, { tahap: "interview", catatan: "catatanku", dilamar_pada: "2026-12-31" });
  assert.deepEqual(ai.status().sambungan.rutin, { dinilai: 1, dibintangi: 1, draf: 0 });
  assert.equal(mcp.batal().sambungan.rutin, null);

  // jalurnya: tanpa API key selalu lewat Claude; dengan API key menurut pilihan pengguna
  assert.equal(ai.status().sambungan.utama, true);
  db.prepare("INSERT INTO setelan VALUES('kunci_claude_samaran','x')").run();
  assert.equal(ai.status().sambungan.utama, false);
  assert.equal(mcp.pilihJalur(true).sambungan.utama, true);

  // isian salah dan alat asing
  assert.equal((await panggil("daftar_lowongan", { jumlah: 999 })).galat, true);
  assert.match((await panggil("toString")).teks, /tidak ada/);

  // tanpa token yang benar tidak ada yang dijawab
  const { pipa } = JSON.parse(fs.readFileSync(path.join(data, BERKAS_JALUR), "utf-8"));
  const jawab = await new Promise<string>((selesai) => {
    let teks = "";
    const s = net.connect(pipa, () => s.write(`${JSON.stringify({ token: "salah", alat: "baca_cv", isi: {} })}\n`));
    s.on("data", (d) => (teks += d)).on("end", () => selesai(teks));
  });
  assert.deepEqual(JSON.parse(jawab), { galat: "Token tidak cocok" });

  // aplikasi dibuka ulang: menyala lagi dengan jalur baru, dan Claude tetap tersambung
  mcp.tutup();
  assert.match((await panggil("baca_cv")).teks, /belum terbuka/);
  mcp = buat();
  await tunggu();
  assert.match((await panggil("baca_cv")).teks, /CV RAPI/);
  ai.simpanCv("baru.pdf", pdf("Lain"));
  assert.match((await panggil("simpan_nilai", { versi_cv, nilai: [nilai(ID[1]!)] })).teks, /sudah berganti/);
  assert.deepEqual(claude, ["daftar", "daftar"]);
  const mati = mcp.atur(false).sambungan;
  assert.deepEqual([mati.aktif, mati.terdaftar, claude.at(-1)], [false, false, "hapus"]);
  await assert.rejects(mcp.minta({ jenis: "pilih" }), /Nyalakan dulu/);
  assert.equal(fs.existsSync(path.join(data, BERKAS_JALUR)), false);
  assert.match((await panggil("baca_cv")).teks, /belum terbuka/);
  mcp = buat();
  assert.equal(fs.existsSync(path.join(data, BERKAS_JALUR)), false);
});

test("usulan kriteria: dititipkan Claude, dan baru berlaku sesudah disetujui pengguna", async () => {
  await siap;
  const folder = path.join(data, "usulan");
  fs.mkdirSync(folder);
  const db = bukaDb(":memory:");
  const hari = hariIni();
  const judul = ["Backend Engineer", "Backend Engineer Salesforce", "Backend Engineer SAP"];
  const id = judul.map((j, i) => {
    const link = `https://jobs.lever.co/u/${i}`;
    db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever',?,?,'Remote, Asia',1,'full-time',?,'','x',?,?,?)").run(link, `pt${i}`, j, hari, hari, hari, kode(link));
    return kode(link);
  });
  const pencarian = { nama: "Engineer", judul: ["backend engineer"], judul_dikecualikan: ["intern"], bentuk: ["full-time" as const], menerima: ["asia"], umur_maksimal_hari: 30 };
  const lama = { pencarian: [pencarian], abaikan_perusahaan: ["Foo, Inc"] };
  const sumber = { status: () => ({ berjalan: false }), simpanKriteria: async (k: any) => terapkanKriteria(db, k, hari) } as any;
  const ai = new Ai(db, { kunci: async () => assert.fail(), buka: async () => assert.fail() }, () => {});
  const tautan: string[] = [];
  const mcp = new Mcp({ db, ai, sumber, data: folder, pasangan: () => "x", tampilkan: () => {}, bukaTautan: async (a) => void tautan.push(new URL(a).searchParams.get("q")!), claude: { daftarkan: () => true, hapus: () => {} }, formulir: {} as any });
  beres.push(() => mcp.tutup());
  const app = buatApp({ db, sumber, ai, mcp } as any);
  const minta = async (method: string, alamat: string, isi?: object) => {
    const h = await app.request(`/api/v1${alamat}`, { method, headers: { "content-type": "application/json" }, body: isi && JSON.stringify(isi) });
    return { status: h.status, data: (await h.json()) as any };
  };
  mcp.atur(true);
  const klien = new Client({ name: "uji", version: "1" });
  await klien.connect(new StdioClientTransport({ command: process.execPath, args: [jembatan], env: { ...(process.env as Record<string, string>), ROLECUB_DATA: folder } }));
  beres.push(() => klien.close());
  const panggil = async (name: string, isi: object = {}) => {
    const h = (await klien.callTool({ name, arguments: { ...isi } })) as any;
    return { galat: !!h.isError, teks: h.content[0].text as string };
  };

  assert.match((await panggil("baca_kriteria")).teks, /belum diisi/);
  await minta("PUT", "/kriteria", lama);
  ai.simpanCv("cv.pdf", pdf("Backend"));
  assert.match((await minta("POST", "/ai/sambungan/minta", { jenis: "kriteria" })).data.error.message, /Nilai dulu/);
  ai.simpanNilai(ai.cv()!.versi, id.map((x, i) => ({ id: x, skor: [90, 20, 65][i]!, ringkas: "r", kuat: [], kurang: [] })));
  assert.equal((await minta("POST", "/ai/sambungan/minta", { jenis: "kriteria" })).status, 200);
  assert.match(tautan.at(-1)!, /usulkan perubahan kriteria/);

  const baca = (await panggil("baca_kriteria")).teks;
  assert.match(baca, /3 lowongan tampil, 3 sudah dinilai/);
  const versi_kriteria = baca.match(/versi_kriteria: (\w+)/)![1]!;
  const usul = (hindari: string[], lain = {}) => ({ versi_kriteria, pencarian: [{ ...pencarian, judul_dikecualikan: ["intern", ...hindari] }], abaikan_perusahaan: ["Foo, Inc"], alasan: ["Skornya rendah."], ...lain });
  assert.match((await panggil("usulkan_kriteria", usul([]))).teks, /sama dengan kriteria sekarang/);
  assert.match((await panggil("usulkan_kriteria", usul(["sap"], { versi_kriteria: "lama" }))).teks, /sudah berubah/);
  assert.equal((await panggil("usulkan_kriteria", usul([], { pencarian: [] }))).galat, true);
  assert.match((await panggil("usulkan_kriteria", usul(["salesforce"]))).teks, /belum berlaku\. 1 lowongan/);
  const pertama = ai.status().sambungan.usulan!;
  assert.deepEqual([pertama.hilang, pertama.layak], [1, 0]);
  assert.match((await panggil("usulkan_kriteria", usul(["salesforce, SAP", "sap"]))).teks, /2 lowongan[\s\S]*termasuk 1/);
  const kedua = ai.status().sambungan.usulan!;
  assert.deepEqual(kedua.kriteria.pencarian[0]!.judul_dikecualikan, ["intern", "salesforce", "SAP"]);
  assert.deepEqual(bacaKriteria(db), lama, "belum berlaku");

  // yang disetujui harus yang dilihat, dan yang ditolak tidak mengubah apa pun
  assert.equal((await minta("PUT", `/ai/usulan/${pertama.id}`)).status, 409);
  assert.equal((await minta("DELETE", `/ai/usulan/${kedua.id}`)).data.sambungan.usulan, null);
  assert.deepEqual(bacaKriteria(db), lama);
  await panggil("usulkan_kriteria", usul(["salesforce"]));
  assert.equal((await minta("PUT", `/ai/usulan/${ai.status().sambungan.usulan!.id}`)).data.sambungan.usulan, null);
  assert.deepEqual(bacaKriteria(db)!.pencarian[0]!.judul_dikecualikan, ["intern", "salesforce"]);
  assert.equal((db.prepare("SELECT count(*) n FROM hasil").get() as any).n, 2);

  // kriteria yang diubah sendiri membatalkan usulan yang menunggu
  const lagi = (await panggil("baca_kriteria")).teks.match(/versi_kriteria: (\w+)/)![1]!;
  assert.equal((await panggil("usulkan_kriteria", usul(["sap"], { versi_kriteria: lagi }))).galat, false);
  const basi = ai.status().sambungan.usulan!.id;
  await minta("PUT", "/kriteria", lama);
  assert.equal(ai.status().sambungan.usulan, null);
  assert.equal((await minta("PUT", `/ai/usulan/${basi}`)).status, 409);
});

test("pengaturan aplikasi Claude: hanya bagian Rolecub yang berubah", () => {
  const akar = path.join(data, "claude");
  const toko = path.join(akar, "Packages", "Claude_abc123", "LocalCache", "Roaming", "Claude");
  const berkas = path.join(toko, "claude_desktop_config.json");
  const isi = () => JSON.parse(fs.readFileSync(berkas, "utf-8"));
  const claude = new ClaudeDesktop(akar, akar, () => pilihPeluncur("C:/Rolecub.exe", "C:/jembatan.cjs", "C:/data", ""));
  assert.equal(claude.daftarkan(), false);

  fs.mkdirSync(toko, { recursive: true });
  const asli = JSON.stringify({ preferences: { a: 1 }, mcpServers: { lain: { command: "x" } } });
  fs.writeFileSync(berkas, `\uFEFF${asli}`);
  assert.equal(claude.daftarkan(), true);
  assert.deepEqual(isi(), { preferences: { a: 1 }, mcpServers: { lain: { command: "x" }, rolecub: { command: "C:/Rolecub.exe", args: ["C:/jembatan.cjs"], env: { ROLECUB_DATA: "C:/data", ELECTRON_RUN_AS_NODE: "1" } } } });
  assert.equal(fs.readFileSync(`${berkas}.sebelum-rolecub`, "utf-8"), asli);
  claude.hapus();
  assert.deepEqual(isi(), JSON.parse(asli));

  // yang rusak dibiarkan
  fs.writeFileSync(berkas, "{ rusak");
  assert.equal(claude.daftarkan(), false);
  claude.hapus();
  assert.equal(fs.readFileSync(berkas, "utf-8"), "{ rusak");

  // belum ada berkasnya
  fs.rmSync(berkas);
  assert.equal(claude.daftarkan(), true);
  claude.hapus();
  assert.deepEqual(isi(), {});
  assert.deepEqual(pilihPeluncur("x", "j", "d", path.dirname(process.execPath)).command.toLowerCase(), process.execPath.toLowerCase());
});
