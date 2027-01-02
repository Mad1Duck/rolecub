import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { type Bursa, type Kriteria, saring, statusLokasi } from "@rolecub/core";
import { bukaDb } from "../src/db";
import { daftar as daftarLowongan } from "../src/lowongan";
import { halaman } from "../src/radar/bursa";
import { bacaKriteria, pindahkanToml, tulisKriteria } from "../src/radar/kriteria";
import { daftar as daftarPapan, lengkapi, type Papan, papanDari } from "../src/radar/papan";
import { dikenal, Pengambil, simpan } from "../src/radar/pengambil";
import { jadwalTerakhir, Radar } from "../src/radar/radar";
import { bentukJudul, daftarMentah, polos, rapikan, rapikanBursa } from "../src/radar/seragam";

const P = { nama: "x", judul: ["product designer"], judul_dikecualikan: ["intern"], bentuk: ["full-time" as const], menerima: ["apac", "asia", "global"], umur_maksimal_hari: 30 };
const B = { judul: "Senior Product Designer", posting: "2026-12-20", remote: true, bentuk: "full-time" as const, lokasi: "Remote, Global", link: "u" };

test("saringan lowongan", () => {
  const s = (x: object) => saring({ ...B, ...x }, P, "2026-12-28");
  assert.equal(s({}), "cocok");
  assert.equal(s({ judul: "Product Designer Intern" }), null);
  assert.equal(s({ judul: "Internal Tools Product Designer" }), "cocok");
  assert.equal(s({ posting: "2026-11-28" }), "cocok");
  assert.equal(s({ posting: "2026-11-27" }), null);
  assert.equal(s({ posting: "" }), null);
  assert.equal(s({ remote: false }), null);
  assert.equal(s({ bentuk: "kontrak" }), null);
  assert.equal(s({ bentuk: "" }), "cocok");
  for (const [l, h] of Object.entries({ Malaysia: null, "Remote - Southeast Asia": "cocok", Remote: "cek", "": "cek", "Remote (US)": null, "APAC; London": "cocok", "Globality HQ": null })) assert.equal(statusLokasi(l, P.menerima), h, l);
});

test("lowongan dari tiap sistem diseragamkan", () => {
  const g = rapikan("greenhouse", { title: "T", location: { name: "Remote - APAC" }, first_published: "2026-12-01T01:00:00-05:00", absolute_url: "u", content: "&lt;p&gt;UTC &amp;amp; +7&lt;/p&gt;" })!;
  assert.deepEqual([g.remote, g.posting, g.isi, g.tenggat], [true, "2026-12-01", "UTC & +7", ""]);
  const x = { title: "T", location: "Berlin", secondaryLocations: [{ location: "APAC" }], jobUrl: "u", isRemote: true, workplaceType: "Hybrid", employmentType: "Contract" };
  const a = rapikan("ashby", x)!;
  assert.deepEqual([a.remote, a.lokasi, a.bentuk], [false, "Berlin; APAC", "kontrak"]);
  assert.equal(rapikan("ashby", { ...x, isListed: false }), null);
  const l = rapikan("lever", { text: "T", categories: { commitment: "Regular Full Time (Salary)", location: "X" }, workplaceType: "remote", createdAt: 1788199939703, hostedUrl: "u" })!;
  assert.deepEqual([l.remote, l.bentuk, l.posting], [true, "full-time", "2026-08-31"]);
  assert.equal(rapikan("lever", { text: "T", categories: {}, hostedUrl: "u", descriptionPlain: "Halo\n\n\n\nDunia", lists: [{ text: "Syarat", content: "<li>A</li><li>B</li>" }], additionalPlain: "Tutup" })!.isi, "Halo\n\nDunia\n\nSyarat\n\n• A\n• B\n\nTutup".replace("Syarat\n\n", "Syarat\n"));
  assert.equal(rapikan("greenhouse", { title: "Designer (Contract)", absolute_url: "u" })!.bentuk, "kontrak");
  assert.equal(rapikan("ashby", { title: "Designer (Contract)", jobUrl: "u", employmentType: "FullTime" })!.bentuk, "full-time");
});

test("Workable digabung per lokasi, Recruitee dibaca, dan berhenti pada tanggalnya", (t) => {
  const w = { title: "T", url: "u", employment_type: "Contract", telecommuting: true, published_on: "2026-12-08", description: "<p>Isi</p>" };
  const m = daftarMentah("workable", { jobs: [{ ...w, locations: [{ city: "", country: "Mexico" }] }, { ...w, locations: [{ city: "Jakarta", country: "Indonesia" }] }, { ...w, url: "v", telecommuting: false, locations: null }] });
  assert.deepEqual(m.map((x) => rapikan("workable", x)), [
    { judul: "T", lokasi: "Mexico; Jakarta, Indonesia", remote: true, bentuk: "kontrak", posting: "2026-12-08", tenggat: "", link: "u", isi: "Isi" },
    { judul: "T", lokasi: "", remote: false, bentuk: "kontrak", posting: "2026-12-08", tenggat: "", link: "v", isi: "Isi" },
  ]);
  const paris = { city: "Paris", country: "France" };
  const o = { title: "T", careers_url: "u", employment_type_code: "parttime_permanent", remote: true, published_at: "2026-12-15 10:26:39 UTC", close_at: null, locations: [paris, paris], description: "<p>Satu</p>", requirements: "<ul><li>Dua</li></ul>" };
  assert.deepEqual(daftarMentah("recruitee", { offers: [o] }).map((x) => rapikan("recruitee", x)), [{ judul: "T", lokasi: "Paris, France", remote: true, bentuk: "part-time", posting: "2026-12-15", tenggat: "", link: "u", isi: "Satu\n\n• Dua" }]);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-uji-"));
  t.after(() => fs.rmSync(data, { recursive: true }));
  fs.mkdirSync(path.join(data, "cc_A"));
  fs.writeFileSync(path.join(data, "cc_A", "a_0.txt"), "recruitee\ta\nashby\tb");
  assert.deepEqual(["2027-02-09", "2027-02-10"].map((h) => dikenal(data, UMUM, [], h).length), [2, 1]);
});

test("isi lowongan tetap berparagraf dan berpoin", () => {
  const h = "<div><h3>Tugas</h3>\n<ul>\n<li><p>Satu &amp; dua</p></li>\n<li>Tiga<ul><li>Anak</li></ul></li><li> </li></ul><p>Gaji &lt;5 juta<br>Tetap&nbsp;</p><p></p><p>Akhir</p></div>";
  const harap = "Tugas\n\n• Satu & dua\n• Tiga\n• Anak\n\nGaji <5 juta\nTetap\n\nAkhir";
  assert.equal(polos(h), harap);
  assert.equal(polos(h.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")), harap);
  assert.equal(polos(null), "");
});

test("bentuk kerja dari judul", () => {
  for (const [judul, harap] of Object.entries({
    "Senior Full Stack Engineer - Verve for Advertisers (VFA) (contract)": "kontrak", "Smart Contract Engineer": "", "Engineer, Contracts Platform": "", "Software Engineer, Contracts": "",
    "Backend Engineer - 6 month contract": "kontrak", "UX Designer (Part-Time)": "part-time", "Designer [Freelance]": "kontrak", "Contract Management Engineer": "", "Engineer | Full Time": "full-time",
    "Engineer (Contract to Hire)": "kontrak", "Internal Tools Engineer": "", "Engineer (Fixed-Term)": "kontrak",
  })) assert.equal(bentukJudul(judul), harap, judul);
});

test("perusahaan dari alamat", () => {
  for (const [u, h] of Object.entries({
    "https://jobs.lever.co/acme/123": ["lever", "acme"], "https://boards.greenhouse.io/embed/job_board?for=acme": ["greenhouse", "acme"], "https://jobs.ashbyhq.com/Acme%20Inc/1": ["ashby", "Acme Inc"],
    "https://jobs.lever.co/robots.txt": null, "https://boards.greenhouse.io/": null, "https://x.com/acme": null,
    "https://apply.workable.com/acme/j/1/": ["workable", "acme"], "https://apply.workable.com/j/1": null, "https://acme.recruitee.com/o/x": ["recruitee", "acme"], "https://recruitee.com/blog": null, "https://www.recruitee.com/blog": null,
  })) assert.deepEqual(papanDari(u), h, u);
});

test("kriteria dari rolecub.toml versi lama dipindahkan sekali; yang rusak dibiarkan", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-uji-"));
  t.after(() => fs.rmSync(folder, { recursive: true }));
  const asli = fs.readFileSync("../radar/rolecub.toml", "utf-8");
  const berkas = path.join(folder, "rolecub.toml");
  const db = bukaDb(":memory:");
  pindahkanToml(db, folder);
  assert.equal(bacaKriteria(db), null);

  t.mock.method(console, "error", () => {});
  fs.writeFileSync(berkas, asli.replace("umur_maksimal_hari = 30", "umur_maksimal_hari = "));
  pindahkanToml(db, folder);
  assert.equal(bacaKriteria(db), null);
  assert.ok(fs.existsSync(berkas));

  fs.writeFileSync(berkas, asli.replace("umur_maksimal_hari = 30", "umur_maksimal_hari = 90"));
  pindahkanToml(db, folder);
  const k = bacaKriteria(db)!;
  assert.deepEqual(k.pencarian.map((p) => [p.nama, p.umur_maksimal_hari]), [["uiux", 60], ["engineer", 30]]);
  assert.deepEqual(k.abaikan_perusahaan, ["jobgether"]);
  assert.deepEqual(fs.readdirSync(folder), ["rolecub.toml.lama"]);
});

test("tanggal pertama terlihat tidak berubah", () => {
  const db = bukaDb(":memory:");
  const b = { judul: "a", lokasi: "", remote: true, bentuk: "" as const, posting: "2026-12-01", tenggat: "", link: "u", isi: "" };
  simpan(db, { papan: ["lever", "a"], status: "ok", lowongan: [b] }, "2026-12-01");
  simpan(db, { papan: ["lever", "a"], status: "ok", lowongan: [{ ...b, posting: "2026-12-20" }] }, "2026-12-20");
  assert.deepEqual({ ...db.prepare("SELECT posting,pertama,terakhir FROM lowongan").get() }, { posting: "2026-12-20", pertama: "2026-12-01", terakhir: "2026-12-20" });
});

// ---- pengambilan utuh dengan indeks dan perusahaan buatan ----

const UMUM = { sampel: 40, benih: 1 };
const ATUR: Kriteria = { abaikan_perusahaan: ["Buang"], pencarian: [{ ...P, judul: ["designer"], judul_dikecualikan: [], menerima: ["global"] }] };
const HARI = "2026-12-30";
function siapkan(t: { after: (f: () => void) => void }) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-uji-"));
  const db = bukaDb(":memory:");
  t.after(() => (db.close(), fs.rmSync(data, { recursive: true })));
  const s = { data, db, mati: new Set<string>(), diminta: [] as string[], diambil: [] as string[], laporan: [] as any[], atur: ATUR, jalan: async (_status = "ok"): Promise<string[]> => [] };
  const teks = async (url: string) => {
    if (s.mati.has("semua")) throw new Error("putus");
    if (url.endsWith("collinfo.json")) return JSON.stringify([{ id: "BARU" }]);
    const host = url.split("url=")[1]!.split("/*")[0]!;
    if (url.includes("showNumPages")) return JSON.stringify({ pages: ["boards.greenhouse.io", "jobs.ashbyhq.com"].includes(host) ? 2 : 0 });
    const halaman = `${host}_${url.split("=").at(-1)}`;
    s.diminta.push(halaman);
    if (s.mati.has(halaman)) throw new Error("putus");
    return Array.from({ length: 50 }, (_, i) => JSON.stringify({ url: `https://${host}/p${halaman.at(-1)}x${i}/1` })).join("\n");
  };
  s.jalan = (status = "ok") =>
    new Pengambil(db, data, () => s.atur, HARI, (k) => s.laporan.push(k), {
      umum: UMUM,
      ambil: async (papan: Papan) => {
        s.diambil.push(papan.join("/"));
        return { papan, status, lowongan: status === "ok" ? [{ judul: "Designer", lokasi: "Remote, Global", remote: true, bentuk: "", posting: "2026-12-20", tenggat: "", link: `https://x.test/${papan.join("/")}`, isi: "isi" }] : [] };
      },
      indeks: (gagal) => lengkapi(data, gagal, teks, async () => {}),
    }).jalan();
  return s;
}

test("hasil masuk sebelum daftar lengkap, sampelnya tetap, dan tidak ada yang diambil dua kali", async (t) => {
  const s = siapkan(t);
  assert.deepEqual(await s.jalan(), []);
  const pertama = s.laporan.findIndex((x) => x.tersimpan);
  const lengkap = s.laporan.findIndex((x) => x.kemajuan?.startsWith("Mendata perusahaan: 4 dari 4"));
  assert.ok(pertama >= 0 && pertama < lengkap, `${pertama} ${lengkap}`);
  for (const p of dikenal(s.data, UMUM).slice(0, 40)) assert.ok(s.diambil.includes(p.join("/")));
  assert.equal(new Set(s.diambil).size, s.diambil.length);
  assert.equal((s.db.prepare("SELECT count(*) n FROM hasil").get() as any).n, s.diambil.length);
});

test("situs lowongan: disimpan per halaman, yang putus dicoba sekali lagi, dan tampil dengan nama perusahaannya", async (t) => {
  const s = siapkan(t);
  const dibuka: string[] = [];
  const x = { companyName: "Acme", title: "Designer", locationRestrictions: [], employmentType: "Full Time", pubDate: 1798600000, applicationLink: "https://h.test/1?utm_source=api", description: "<p>Isi</p>" };
  await new Pengambil(s.db, s.data, () => ({ ...ATUR, pencarian: [{ ...ATUR.pencarian[0]!, menerima: ["worldwide"] }] }), HARI, (k) => s.laporan.push(k), {
    umum: { ...UMUM, bursa: ["himalayas", "remoteok"] },
    halaman: async function* (sistem) {
      dibuka.push(sistem);
      if (sistem === "himalayas") return yield [x, { ...x, companyName: "Buang", applicationLink: "https://h.test/2" }];
      yield [{ company: "Lain", position: "Designer", location: "Worldwide", date: "2026-12-29T00:00:00Z", url: "https://r.test/1" }];
      if (dibuka.length === 2) throw new Error("putus");
    },
    ambil: async (papan) => ({ papan, status: "ok", lowongan: [] }),
    indeks: async function* () {
      fs.mkdirSync(path.join(s.data, "cc_A"));
      fs.writeFileSync(path.join(s.data, "cc_A", "a_0.txt"), "ashby\tb");
      yield [1, 1];
    },
  }).jalan();
  assert.deepEqual(dibuka, ["himalayas", "remoteok", "remoteok"]);
  const keadaan = s.laporan.filter((k) => k.rincian).map((k) => k.rincian.sumber.slice(0, 2).map((x: any) => `${x.keadaan} ${x.lowongan}`).join(", "));
  assert.equal(keadaan[0], "menunggu 0, menunggu 0");
  for (const k of ["jalan 2, menunggu 0", "selesai 2, gagal 1"]) assert.ok(keadaan.includes(k), k);
  assert.equal(keadaan.at(-1), "selesai 2, selesai 1");
  assert.deepEqual(daftarLowongan(s.db).map((b) => [b.perusahaan, b.sistem, b.lokasi, b.posting, b.link]), [
    ["Lain", "remoteok", "Worldwide", "2026-12-29", "https://r.test/1"],
    ["Acme", "himalayas", "Worldwide", "2026-12-30", "https://h.test/1?utm_source=api"],
  ].sort((a, b) => b[3]!.localeCompare(a[3]!)));
});

test("halaman situs lowongan dan bentuk isinya", async () => {
  const baca = async (sistem: Bursa) => {
    const isi: unknown[] = [];
    const ambil = async (url: string) => (url.includes("remotejobs.org") ? { data: [url.slice(-2)], pagination: { has_more: !url.endsWith("=50") } } : url.includes("remotefirst") ? { jobs: url.includes("page=2") ? [] : ["b"] } : url.includes("remoteok") ? [{ legal: "x" }, { position: "T" }] : url.includes("himalayas") ? { jobs: url.endsWith("page=3") ? [] : [url.at(-1)] } : { jobs: [url.split("cursor=")[1] ?? ""], nextCursor: url.includes("cursor") ? null : "k/1" });
    for await (const h of halaman(sistem, { ambil, tunggu: async () => {} })) isi.push(...h);
    return isi;
  };
  assert.deepEqual(await baca("remoteok"), [{ position: "T" }]);
  assert.deepEqual(await baca("himalayas"), ["1", "2"]);
  assert.deepEqual(await baca("jobicy"), ["", "k%2F1"]);
  assert.deepEqual(await baca("remotejobs"), ["=0", "50"]);
  assert.equal((await baca("remotefirst")).length, 6);
  const r = (location_normalization: unknown) => rapikanBursa("remotejobs", { company: { name: "A &amp; B" }, title: "T", location: "Anywhere in the World", location_normalization, type: "Contract", posted_at: "2026-12-30T14:29:56+00:00", url: "u" });
  assert.deepEqual([r(null), r({ allowed_countries: ["ID", ..."ABCDEF"] }), r({ work_arrangement: "hybrid" })].map((b) => [b.lokasi, b.remote]), [["Anywhere in the World", true], ["Indonesia dan 6 negara lain", true], ["Anywhere in the World", false]]);
  assert.deepEqual([r(null).perusahaan, r(null).bentuk, r(null).posting], ["A & B", "kontrak", "2026-12-30"]);
  assert.equal(rapikanBursa("remotefirst", { company_name: "A", title: "T", locations: [], published_at: "2027-01-01T08:37:16", url: "u" }).lokasi, "");
  const h = (locationRestrictions: string[]) => rapikanBursa("himalayas", { companyName: "A", title: "T", locationRestrictions, employmentType: "Contractor", pubDate: 1798700000, applicationLink: "u" });
  assert.deepEqual([h([]).lokasi, h(["Indonesia", "Vietnam"]).lokasi, h(["A", "B", "C", "D", "E", "F", "Indonesia"]).lokasi, h([]).bentuk], ["Worldwide", "Indonesia, Vietnam", "Indonesia dan 6 negara lain", "kontrak"]);
  const j = rapikanBursa("jobicy", { companyName: "A &amp; B", jobTitle: "T", jobGeo: "APAC,  Canada", jobType: ["Part-Time"], pubDate: "2026-12-31T07:55:14+00:00", url: "u" });
  assert.deepEqual([j.perusahaan, j.lokasi, j.bentuk, j.posting], ["A & B", "APAC, Canada", "part-time", "2026-12-31"]);
});

test("pengambilan yang terputus dilanjutkan tanpa mengulang", async (t) => {
  const s = siapkan(t);
  s.mati.add("jobs.ashbyhq.com_1");
  assert.equal((await s.jalan()).length, 1);
  s.mati.clear();
  s.diminta = [];
  assert.deepEqual(await s.jalan(), []);
  assert.deepEqual(s.diminta, ["jobs.ashbyhq.com_1"]);
  assert.equal(new Set(s.diambil).size, s.diambil.length);
});

test("indeks mati: daftar lama dipakai", async (t) => {
  const s = siapkan(t);
  fs.mkdirSync(path.join(s.data, "cc_LAMA"));
  fs.writeFileSync(path.join(s.data, "cc_LAMA", "a_0.txt"), "ashby\tSatu\nashby\tbuang");
  s.mati.add("semua");
  assert.equal((await s.jalan()).length, 1);
  assert.deepEqual(s.diambil, ["ashby/Satu"]);
  assert.equal(daftarPapan(s.data).length, 2);
});

test("internet mati: gagal, dan hasil lama tidak dikosongkan", async (t) => {
  const s = siapkan(t);
  await s.jalan();
  const jumlah = () => (s.db.prepare("SELECT count(*) n FROM hasil").get() as any).n;
  const lama = jumlah();
  s.db.exec("DELETE FROM papan");
  await assert.rejects(s.jalan("TypeError"));
  assert.ok(lama > 0);
  assert.equal(jumlah(), lama);
});

test("kriteria yang diubah selagi mengambil langsung dipakai", async (t) => {
  const s = siapkan(t);
  const jalan = s.jalan();
  await new Promise((r) => setTimeout(r, 5));
  s.atur = { ...ATUR, pencarian: [{ ...ATUR.pencarian[0]!, nama: "baru" }] };
  await jalan;
  assert.deepEqual(s.db.prepare("SELECT DISTINCT pencarian FROM hasil").all().map((b) => b.pencarian), ["baru"]);
});

// ---- jadwal ----

test("jadwal 06.00 WIB: yang terlewat dikejar, yang gagal diulang tiga kali lalu menunggu besok", () => {
  const wib = (t: string) => Date.parse(`${t}+07:00`);
  assert.equal(jadwalTerakhir(wib("2026-12-30T05:59:00")), wib("2026-12-29T06:00:00"));
  assert.equal(jadwalTerakhir(wib("2026-12-30T06:00:00")), wib("2026-12-30T06:00:00"));

  let kini = wib("2026-12-30T09:00:00");
  let kirim: (p: any) => void = () => {};
  const mulai: string[] = [];
  const db = bukaDb(":memory:");
  const buat = () => new Radar(db, (hari, terima) => ((kirim = terima), mulai.push(hari), () => {}), () => {}, () => kini);
  let r = buat();
  r.periksa();
  assert.equal(mulai.length, 0, "belum ada kriteria");
  tulisKriteria(db, ATUR);
  r.periksa();
  assert.equal(r.status().berjalan, true);
  assert.throws(() => r.mulai(), /sedang berjalan/);
  kirim({ tersimpan: 2 });
  kirim({ tersimpan: 3 });
  assert.equal(r.status().tersimpan, 5);
  kirim({ selesai: true, catatan: [] });
  r.periksa();
  assert.equal(mulai.length, 1, "sudah selesai hari ini");
  assert.equal(r.status().berikutnya, new Date(wib("2026-12-31T06:00:00")).toISOString());

  kini = wib("2026-12-31T06:01:00");
  for (let i = 0; i < 3; i++) {
    r.periksa();
    assert.equal(mulai.length, 2 + i);
    kirim({ gagal: "putus" });
    assert.equal(r.status().gagal, "putus");
    r.periksa();
    assert.equal(mulai.length, 2 + i, "belum satu jam");
    kini += 3_600_000;
  }
  r.periksa();
  assert.equal(mulai.length, 4, "menyerah sampai besok");
  kini = wib("2027-01-01T06:00:00");
  r.periksa();
  assert.equal(mulai.length, 5);

  // aplikasi ditutup di tengah jalan lalu dibuka lagi: dilanjutkan dengan tanggal yang sama
  kini = wib("2027-01-01T08:00:00");
  r = buat();
  r.periksa();
  assert.deepEqual(mulai.slice(-2), [mulai.at(-1), mulai.at(-1)]);
});
