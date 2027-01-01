import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock, test, type TestContext } from "node:test";
import { hariTanpaKabar, usulanTahap } from "@rolecub/core";
import { bukaDb, kode } from "../src/db";
import { alamatBalas, jenisEmail, type Pesan, uraikanPesan } from "../src/gmail/baca";
import { Gmail, kataAwal, pencarian } from "../src/gmail/gmail";
import { daftar, simpanLamaran } from "../src/lowongan";

const b64 = (teks: string) => Buffer.from(teks).toString("base64url");
const pesan = (id: string, waktu: string, dari: string, perihal: string, isi: string, lain: Partial<Pesan> = {}): Pesan => ({
  id, threadId: `u-${id}`, internalDate: String(Date.parse(waktu)), labelIds: ["INBOX"],
  payload: { mimeType: "multipart/alternative", headers: [{ name: "From", value: dari }, { name: "Subject", value: perihal }], parts: [{ mimeType: "text/plain", body: { data: b64(isi) } }] },
  ...lain,
});
const KONFIRMASI = `Hi Uji,

Thank you for applying to Acme Labs! Your application has been received and we will review it right away.

If your application seems like a good fit for the position we will contact you soon to schedule an
interview. If you are not selected for this position, keep an eye on our jobs page.

Regards,
Acme Labs`;

test("jenis email: janji bersyarat dan kutipan bukan kabar", () => {
  const jenis = (isi: string, perihal = "Acme") => jenisEmail(perihal, isi);
  assert.equal(jenis(KONFIRMASI), "konfirmasi");
  for (const isi of [
    "Thank you for your interest in Acme. Unfortunately, we have decided not to move forward with your application.",
    "We won’t be moving forward with your candidacy at this time.",
    "After careful consideration, we've decided to pursue other candidates.",
    "We regret to inform you that the position has been filled.",
    "Terima kasih sudah melamar. Mohon maaf, kami belum bisa melanjutkan lamaran Anda.",
  ]) assert.equal(jenis(isi), "ditolak", isi);
  for (const isi of [
    "Thanks for applying! We'd love to chat. Please pick a time here: https://calendly.com/acme/30min",
    "We were impressed and would like to invite you to an interview next week.",
    "I am pleased to offer you an interview with our team lead. Please book a call.",
    "Kami mengundang Anda untuk wawancara hari Senin.",
  ]) assert.equal(jenis(isi), "interview", isi);
  assert.equal(jenis("We are thrilled to offer you the position of Engineer."), "diterima");
  assert.equal(jenis("Here is our monthly product update."), "lain");
});

test("membaca pesan: HTML, kutipan, email keluar, dan alamat balas", () => {
  const html = uraikanPesan(pesan("1", "2026-12-20T00:00:00Z", "A <a@b.test>", "Re: x", "", { payload: { headers: [], parts: [{ mimeType: "multipart/related", parts: [{ mimeType: "text/html", body: { data: b64('<style>p{}</style><p>Halo&nbsp;Uji</p><div class="gmail_quote">We regret to inform you</div>') } }] }] } }));
  assert.equal(html.isi, "Halo Uji");
  assert.equal(html.jenis, "lain");
  const balasan = uraikanPesan(pesan("2", "2026-12-20T00:00:00Z", "a@b.test", "Re: x", "Noted, thanks.\n\nOn Mon, Dec 1, 2026 at 9:00 AM Uji <uji@x.test> wrote:\n> We regret to inform you\n"));
  assert.equal(balasan.isi, "Noted, thanks.");
  const keluar = uraikanPesan(pesan("3", "2026-12-20T00:00:00Z", "uji@x.test", "Follow up", "I would love to chat", { labelIds: ["SENT"] }));
  assert.deepEqual([keluar.masuk, keluar.jenis], [false, "lain"]);
  assert.equal(alamatBalas('"Rina" <rina@acme.test>'), "rina@acme.test");
  for (const x of ["Acme <no-reply@us.greenhouse-mail.io>", "noreply@ashbyhq.com", "bukan alamat"]) assert.equal(alamatBalas(x), null);
});

test("kata pencarian aman dan mencakup nama yang disambung", () => {
  assert.equal(kataAwal("acme-labs"), "acme labs");
  assert.equal(kataAwal("acmecareers"), "acme");
  assert.equal(kataAwal("jobs"), "jobs");
  const q = pencarian('acme" OR (labs)', "2026-12-20");
  assert.ok(q.includes('from:"acme OR labs"') && q.includes('subject:"acmeORlabs"'));
  assert.equal(q.split('"').length % 2, 1);
});

const LINK = ["https://jobs.lever.co/acme-labs/1", "https://jobs.lever.co/acme-labs/2", "https://jobs.lever.co/lain/3"];
const ID = LINK.map(kode);
const KLIEN = { id: "12-ab.apps.googleusercontent.com", rahasia: "GOCSPX-rahasia-uji" };
const REFRESH = "1//refresh-rahasia";

/** Google tiruan di balik fetch; permintaan ke port lokal tetap sungguhan. */
function siapkan(t: TestContext) {
  const db = bukaDb(":memory:");
  for (const [i, link] of LINK.entries())
    db.prepare("INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?,'lever',?,?,'Remote',1,'','2026-12-01','','isi','2026-12-01','2026-12-01',?)").run(link, link.split("/")[3]!, ["Designer", "Engineer", "Writer"][i]!, ID[i]!);
  const g = { kini: Date.parse("2026-12-30T03:00:00Z"), kotak: [] as Pesan[], izin: "https://www.googleapis.com/auth/gmail.readonly", dicabut: false, mati: false, cari: [] as string[], minta: [] as string[], tantangan: "" };
  const asli = globalThis.fetch;
  const jawab = (isi: unknown, status = 200) => new Response(JSON.stringify(isi), { status });
  mock.method(globalThis, "fetch", async (alamat: string | URL, isi?: RequestInit) => {
    const url = new URL(String(alamat));
    if (url.hostname === "127.0.0.1") return asli(alamat, isi);
    if (g.mati) throw new TypeError("internet mati");
    g.minta.push(`${isi?.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/token") {
      const badan = isi!.body as URLSearchParams;
      assert.equal(badan.get("client_secret"), KLIEN.rahasia);
      if (badan.get("grant_type") === "refresh_token") return g.dicabut || badan.get("refresh_token") !== REFRESH ? jawab({ error: "invalid_grant" }, 400) : jawab({ access_token: "akses", expires_in: 3600 });
      const sah = createHash("sha256").update(badan.get("code_verifier")!).digest("base64url") === g.tantangan;
      return sah ? jawab({ access_token: "akses", expires_in: 3600, refresh_token: REFRESH, scope: g.izin }) : jawab({ error: "invalid_grant" }, 400);
    }
    if (url.pathname === "/revoke") return jawab({});
    if (g.dicabut) return jawab({}, 401);
    if (url.pathname.endsWith("/profile")) return jawab({ emailAddress: "uji@gmail.test" });
    if (url.pathname.endsWith("/messages")) {
      const q = url.searchParams.get("q")!;
      g.cari.push(q);
      const kata = q.match(/from:"([^"]+)"/)![1]!;
      return jawab({ messages: g.kotak.filter((p) => p.payload.headers!.some((h) => h.value.toLowerCase().includes(kata))).map(({ id }) => ({ id })) });
    }
    return jawab(g.kotak.find((p) => url.pathname.endsWith(`/${p.id}`)));
  });
  t.after(() => mock.restoreAll());
  let browser = "";
  const balik = (b: Buffer) => Buffer.from(b).reverse();
  const gmail = new Gmail({ klien: KLIEN, db, brankas: { kunci: async (x) => balik(Buffer.from(x)), buka: async (b) => balik(b).toString() }, bukaBrowser: async (a) => void (browser = a), siarkan: () => {}, kini: () => g.kini });
  t.after(() => gmail.tutup());
  const tenang = async () => {
    for (let i = 0; i < 200 && gmail.status().memeriksa; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(gmail.status().memeriksa, false);
  };
  const antar = (ubah: Record<string, string> = { code: "sah" }) => {
    const q = new URL(browser).searchParams;
    g.tantangan = q.get("code_challenge")!;
    return asli(`${q.get("redirect_uri")}/?${new URLSearchParams({ state: q.get("state")!, ...ubah })}`);
  };
  const sambung = async () => {
    await gmail.sambung();
    const hasil = await (await antar()).text();
    await tenang();
    return hasil;
  };
  const baris = (i: number) => daftar(db).find((b) => b.id === ID[i])!;
  const lamar = (i: number, sejak: string) => (simpanLamaran(db, ID[i]!, { tahap: "dilamar", catatan: "" }), db.prepare("UPDATE lamaran SET dilamar_pada=? WHERE id=?").run(sejak, ID[i]!));
  return { db, g, gmail, tenang, antar, sambung, baris, lamar, browser: () => new URL(browser) };
}

test("menyambungkan: izin baca saja, terkunci di database, dan state yang salah ditolak", async (t) => {
  const s = siapkan(t);
  await assert.rejects(new Gmail({ klien: null, db: s.db, brankas: {} as never, bukaBrowser: async () => {}, siarkan: () => {} }).sambung(), /belum terdaftar/);
  assert.equal((await s.gmail.sambung()).menunggu, true);
  assert.equal(s.browser().searchParams.get("scope"), "https://www.googleapis.com/auth/gmail.readonly");
  assert.equal((await s.antar({ code: "sah", state: "palsu" })).status, 404);
  assert.equal(s.gmail.status().menunggu, true);

  s.g.izin = "openid";
  assert.match(await (await s.antar()).text(), /Belum berhasil/);
  assert.match(s.gmail.status().pesan, /belum dicentang/);
  assert.equal(s.gmail.status().alamat, null);

  s.g.izin = "https://www.googleapis.com/auth/gmail.readonly";
  await s.gmail.sambung();
  assert.match(await (await s.antar()).text(), /Gmail tersambung/);
  await s.tenang();
  assert.equal(s.gmail.status().alamat, "uji@gmail.test");
  const isi = JSON.stringify(s.db.prepare("SELECT * FROM setelan").all());
  assert.ok(!isi.includes(REFRESH) && !isi.includes("GOCSPX"));
});

test("email dicocokkan ke lamarannya, mengusulkan tahap, dan tidak diunduh dua kali", async (t) => {
  const s = siapkan(t);
  s.lamar(0, "2026-12-10");
  s.lamar(1, "2026-12-10");
  s.g.kotak = [
    pesan("a", "2026-12-10T05:00:00Z", "Acme Labs <no-reply@hire.lever.co>", "Thank you for applying to Acme Labs", `Designer\n${KONFIRMASI}`),
    pesan("b", "2026-12-20T05:00:00Z", "Rina at Acme Labs <rina@acme.test>", "Engineer role", "We would like to invite you to an interview."),
    pesan("c", "2026-12-21T05:00:00Z", "Toko <x@toko.test>", "Diskon", "We regret to inform you"),
  ];
  await s.sambung();
  assert.equal(s.g.cari.length, 2, "yang tidak dilamar tidak dicari");
  assert.ok(!s.g.minta.some((m) => m.endsWith("/c")));
  assert.deepEqual(s.gmail.email(ID[0]!).email.map((e) => [e.id, e.jenis]), [["a", "konfirmasi"]]);
  assert.deepEqual(s.gmail.email(ID[1]!).email.map((e) => [e.id, e.jenis]), [["b", "interview"]]);
  assert.deepEqual(s.gmail.semua().map((e) => [e.id, e.judul, e.perusahaan, e.terpotong]), [["b", "Engineer", "acme-labs", false], ["a", "Designer", "acme-labs", false]]);
  assert.equal(s.gmail.semua()[0]!.isi, "We would like to invite you to an interview.");
  assert.equal(s.gmail.email(ID[1]!).balas!.kepada, "rina@acme.test");
  assert.equal(s.gmail.email(ID[0]!).balas, null);
  // konfirmasi otomatis tidak dihitung sebagai kabar
  assert.equal(hariTanpaKabar(s.baris(0)), 20);
  assert.equal(usulanTahap(s.baris(1)), "interview");
  assert.equal(hariTanpaKabar(s.baris(1)), null);

  const unduh = () => s.g.minta.filter((m) => /messages\/[ab]$/.test(m)).length;
  const n = unduh();
  s.gmail.periksa();
  assert.equal(s.gmail.status().memeriksa, false, "belum 30 menit");
  s.g.kini += 31 * 60_000;
  s.gmail.periksa();
  await s.tenang();
  // yang ternyata milik lamaran lain di perusahaan yang sama dibaca ulang, yang sudah tersimpan tidak
  assert.ok(unduh() <= n + 2);

  simpanLamaran(s.db, ID[1]!, { tahap: "interview", catatan: "" });
  s.gmail.tanggapi(ID[1]!);
  assert.equal(usulanTahap(s.baris(1)), null);
  assert.equal(hariTanpaKabar(s.baris(1)), 10, "sesudah interview juga diingatkan");
});

test("follow up yang dikirim mengulang hitungan hari; kata pencarian bisa dibetulkan", async (t) => {
  const s = siapkan(t);
  s.lamar(2, "2026-12-10");
  s.g.kotak = [pesan("k", "2026-12-28T05:00:00Z", "uji@gmail.test", "Follow up: Writer at Nama Asli", "Halo", { labelIds: ["SENT"] })];
  await s.sambung();
  assert.equal(hariTanpaKabar(s.baris(2)), 20);
  s.gmail.ubahKata(ID[2]!, "nama asli");
  await s.tenang();
  assert.equal(s.gmail.email(ID[2]!).email[0]!.masuk, false);
  assert.equal(hariTanpaKabar(s.baris(2)), null);
});

test("internet mati dicoba lagi; izin yang habis menunggu disambungkan ulang; memutuskan menghapus semuanya", async (t) => {
  const s = siapkan(t);
  s.lamar(0, "2026-12-10");
  s.g.kotak = [pesan("b", "2026-12-20T05:00:00Z", "Acme Labs <rina@acme.test>", "Halo", "Halo")];
  await s.sambung();
  const { diperiksa } = s.gmail.status();
  s.g.mati = true;
  s.g.kini += 31 * 60_000;
  s.gmail.periksa();
  await s.tenang();
  assert.match(s.gmail.status().pesan, /tidak bisa dihubungi/);
  assert.equal(s.gmail.status().diperiksa, diperiksa);
  s.g.mati = false;
  s.gmail.periksa();
  await s.tenang();
  assert.equal(s.gmail.status().pesan, "");

  s.g.dicabut = true;
  s.g.kini += 31 * 60_000;
  s.gmail.periksa();
  await s.tenang();
  assert.match(s.gmail.status().pesan, /Sambungkan lagi/);
  const n = s.g.minta.length;
  s.gmail.periksa();
  assert.equal(s.g.minta.length, n);
  assert.equal(s.gmail.email(ID[0]!).email.length, 1, "email lama tetap terlihat");
  s.g.dicabut = false;
  await s.gmail.sambung();
  await s.antar();
  await s.tenang();
  assert.equal(s.gmail.status().pesan, "");

  const putus = await s.gmail.putuskan();
  assert.deepEqual([putus.alamat, putus.diperiksa], [null, null]);
  assert.ok(s.g.minta.includes("POST /revoke"));
  assert.equal(s.gmail.email(ID[0]!).email.length, 0);
  assert.equal(s.db.prepare("SELECT 1 FROM setelan WHERE kunci='gmail_izin'").get(), undefined);
});

test("akun berganti selagi memeriksa: database boleh langsung ditutup", async (t) => {
  const s = siapkan(t);
  s.lamar(0, "2026-12-10");
  await s.sambung();
  s.g.kotak = [pesan("b", "2026-12-20T05:00:00Z", "Acme Labs <rina@acme.test>", "Halo", "Halo")];
  s.gmail.mulai();
  await s.gmail.tutup();
  s.db.close();
  await new Promise((r) => setTimeout(r, 50));
});
