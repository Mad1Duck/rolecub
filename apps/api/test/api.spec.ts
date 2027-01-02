/** Butuh Redis dan Postgres yang sudah dimigrasi: `bun run infra:up && bun run db:migrate`. Data yang ada tidak diubah. */
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { hariIni } from "@rolecub/core";
import type { Kriteria } from "@rolecub/core/kriteria";
import { eq, inArray, like, TransactionRollbackError } from "drizzle-orm";
import { Queue, type Worker } from "bullmq";
import { websocket } from "hono/bun";
import { container } from "hono-forge";
import { createApp } from "../src/app";
import { env } from "../src/env";
import { db } from "../src/infra/database/client";
import { impor, kodeMasuk, lamaran, lowongan, pengguna, sesi, sumber } from "../src/infra/database/schema";
import { Logger } from "../src/infra/logger";
import { type Baris, keluaranSchema, selesaikan, simpanLowongan } from "../src/infra/radar";
import { RadarPekerja } from "../src/modules/radar/radar.pekerja";
import { RadarService } from "../src/modules/radar/radar.service";
import { kode, sidik } from "../src/shared/kode";

const tanda = `uji-${crypto.randomUUID()}`;
// antrean sendiri dan program tiruan yang selalu gagal, jadi lowongan asli di database tidak tersentuh
Object.assign(env, { NODE_ENV: "test", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", ADMIN_EMAIL: [], RADAR_OTOMATIS: false, RADAR_ANTREAN: `uji-${crypto.randomUUID()}` });
env.RADAR_DIR = mkdtempSync(path.join(tmpdir(), "radar-"));
writeFileSync(
  path.join(env.RADAR_DIR, "radar.py"),
  `import json, sys, time
print(json.dumps({"kemajuan": "hari " + sys.argv[-1] + " " + str(len([t for t in json.loads(sys.argv[sys.argv.index("--tambahan") + 1]) if "${tanda}" in t[1]])), "rincian": {"sumber": [{"sistem": "lever", "keadaan": "jalan", "lowongan": 5, "perusahaan": 2}], "perusahaan": {"selesai": 2, "total": 9}, "terbaru": []}}), flush=True)
time.sleep(1.5)
raise SystemExit("internet mati")`,
);
container.resolve(RadarPekerja);
const app = await createApp();
const server = Bun.serve({ port: 0, fetch: app.fetch, websocket });
const hari = hariIni();
const sha = (teks: string) => createHash("sha256").update(teks).digest("hex");
const link = (nomor: number) => `https://a.test/${tanda}/${nomor}`;
const id = [1, 2, 3].map((n) => kode(link(n)));

const baris = (nomor: number, ubah: Partial<Baris> = {}) =>
  (keluaranSchema.parse({ hasil: [{ sistem: "ashby", perusahaan: tanda, judul: `Judul ${nomor}`, lokasi: "Remote, Global", bentuk: "", posting: hari, tenggat: "", pertama: hari, terakhir: hari, link: link(nomor), isi: `Isi ${nomor}`, ...ubah }] }) as { hasil: Baris[] }).hasil[0]!;
const kriteria = (judul: string, ubah: Partial<Kriteria> = {}): Kriteria => ({
  pencarian: [{ nama: "utama", judul: [judul], judul_dikecualikan: [], bentuk: ["full-time"], menerima: ["global"], umur_maksimal_hari: 30 }],
  abaikan_perusahaan: [],
  ...ubah,
});

let alamatIp = 0;
/** Tiap panggilan memakai alamat lain, supaya tidak kena pembatas permintaan. */
const minta = (alamat: string, init: RequestInit = {}) => app.request(alamat, { ...init, headers: { host: "localhost", "x-forwarded-for": `10.0.${alamatIp >> 8}.${alamatIp++ & 255}`, ...(init.headers as object) } });
async function panggil(alamat: string, method = "GET", { body, token, headers }: { body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const res = await minta(alamat, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const teks = await res.text();
  return { status: res.status, data: (teks ? JSON.parse(teks) : null) as any };
}
const kuki = (res: Response, nama: string) => res.headers.getSetCookie().find((k) => k.startsWith(`${nama}=`))?.split(";")[0];

/** Dari /masuk sampai halaman login uji dikirim. */
async function lewatUji(nama: string, tujuan = "") {
  const mulai = await minta(`/v1/akun/masuk${tujuan}`);
  expect(mulai.headers.get("location")).toBe("/api/v1/akun/uji");
  return minta("/v1/akun/uji", { method: "POST", headers: { cookie: kuki(mulai, "rolecub_masuk")!, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ nama: `${tanda} ${nama}` }).toString() });
}
async function masuk(nama: string) {
  return kuki(await lewatUji(nama), "rolecub_sesi")!.split("=")[1]!;
}

let ana = "";
let budi = "";
beforeAll(async () => {
  await simpanLowongan(db, [baris(1, { judul: "Product Designer" }), baris(2, { judul: "Backend Engineer", lokasi: "Remote" }), baris(3, { judul: "Backend Engineer", lokasi: "Remote, US" })]);
  [ana, budi] = [await masuk("Ana"), await masuk("Budi")];
});

const fetchAsli = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchAsli;
  Object.assign(env, { NODE_ENV: "test", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", ADMIN_EMAIL: [] });
});

afterAll(async () => {
  await db.delete(pengguna).where(like(pengguna.googleSub, `%${tanda}%`));
  await db.delete(lowongan).where(eq(lowongan.perusahaan, tanda));
  await db.delete(sumber).where(like(sumber.papan, `${tanda}%`));
  server.stop(true);
  await container.shutdown();
  const antrean = new Queue(env.RADAR_ANTREAN, { connection: { url: env.REDIS_URL } });
  await antrean.obliterate({ force: true });
  await antrean.close();
  rmSync(env.RADAR_DIR, { recursive: true, force: true });
});

test("tanpa login semua data ditolak", async () => {
  for (const [method, alamat] of [["GET", "/akun/saya"], ["DELETE", "/akun/saya"], ["DELETE", "/akun/sesi"], ["GET", "/kriteria"], ["PUT", "/kriteria"], ["GET", "/lowongan"], ["POST", "/lowongan/isi"], ["GET", `/lowongan/${id[0]}`], ["PUT", `/lamaran/${id[0]}`], ["DELETE", `/lamaran/${id[0]}`], ["GET", "/sumber"], ["POST", "/sumber"], ["POST", "/sumber/hapus"]])
    expect([alamat, (await panggil(`/v1${alamat}`, method, { token: "ngawur" })).status]).toEqual([alamat, 401]);
});

test("masuk lewat web: nama yang sama akun yang sama, keluar mematikan sesinya", async () => {
  const lagi = await masuk("Ana");
  const saya = (token: string) => panggil("/v1/akun/saya", "GET", { headers: { cookie: `rolecub_sesi=${token}` } });
  const { data } = await saya(ana);
  expect(data.nama).toBe(`${tanda} Ana`);
  expect((await saya(lagi)).data).toEqual(data);
  expect((await saya(budi)).data.id).not.toBe(data.id);
  await panggil("/v1/akun/sesi", "DELETE", { token: lagi });
  expect((await saya(lagi)).status).toBe(401);
  expect((await saya(ana)).status).toBe(200);
  // token aslinya tidak pernah disimpan
  expect(await db.$count(sesi, eq(sesi.tokenHash, ana))).toBe(0);
});

test("sesi yang lama tidak dipakai berakhir", async () => {
  const token = await masuk("Lama");
  await db.update(sesi).set({ dipakai: new Date(Date.now() - 91 * 86_400_000) }).where(eq(sesi.tokenHash, sha(token)));
  expect((await panggil("/v1/akun/saya", "GET", { token })).status).toBe(401);
});

test("masuk dari aplikasi desktop: kode sekali pakai dan hanya untuk yang memegang rahasianya", async () => {
  const minta1 = async () => {
    const tujuan = new URL((await lewatUji("Ana", `?port=45678&tantangan=${sha("rahasia")}`)).headers.get("location")!);
    expect(tujuan.origin).toBe("http://127.0.0.1:45678");
    return tujuan.searchParams.get("kode")!;
  };
  const tukar = (kode: string, rahasia: string) => panggil("/v1/akun/tukar", "POST", { body: { kode, rahasia } });
  const kode1 = await minta1();
  const { data } = await tukar(kode1, "rahasia");
  expect(data.akun.nama).toBe(`${tanda} Ana`);
  expect((await panggil("/v1/akun/saya", "GET", { token: data.token })).data).toEqual(data.akun);
  expect((await tukar(kode1, "rahasia")).status).toBe(400);

  const kode2 = await minta1();
  expect((await tukar(kode2, "salah")).status).toBe(400);
  expect((await tukar(kode2, "rahasia")).status).toBe(400);

  const kode3 = await minta1();
  await db.update(kodeMasuk).set({ dibuat: new Date(Date.now() - 3 * 60_000) }).where(eq(kodeMasuk.kodeHash, sha(kode3)));
  expect((await tukar(kode3, "rahasia")).status).toBe(400);

  expect((await minta("/v1/akun/masuk?port=45678")).status).toBe(400);
  expect((await minta(`/v1/akun/masuk?port=80&tantangan=${sha("x")}`)).status).toBe(400);
});

test("masuk dengan Google: state dan penerima tokennya diperiksa", async () => {
  Object.assign(env, { NODE_ENV: "production", GOOGLE_CLIENT_ID: "klien", GOOGLE_CLIENT_SECRET: "sandi" });
  let klaim: object = {};
  const kiriman: URLSearchParams[] = [];
  globalThis.fetch = (async (_: unknown, init: RequestInit) => {
    kiriman.push(init.body as URLSearchParams);
    return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(klaim)).toString("base64url")}.x` });
  }) as unknown as typeof fetch;
  const coba = async (ubah: object = {}, state?: string) => {
    klaim = { iss: "https://accounts.google.com", aud: "klien", exp: Date.now() / 1000 + 60, sub: `google-${tanda}`, name: "Citra", ...ubah };
    const mulai = await minta("/v1/akun/masuk", { headers: { "x-forwarded-proto": "https", host: "rolecub.test" } });
    const google = new URL(mulai.headers.get("location")!);
    expect(google.host).toBe("accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe("https://rolecub.test/api/v1/akun/google/callback");
    expect(mulai.headers.getSetCookie()[0]).toContain("Secure");
    return minta(`/v1/akun/google/callback?code=abc&state=${state ?? google.searchParams.get("state")}`, { headers: { cookie: kuki(mulai, "rolecub_masuk")!, "x-forwarded-proto": "https", host: "rolecub.test" } });
  };
  const berhasil = await coba();
  expect(berhasil.headers.get("location")).toBe("/");
  expect(kiriman[0]!.get("redirect_uri")).toBe("https://rolecub.test/api/v1/akun/google/callback");
  expect((await panggil("/v1/akun/saya", "GET", { headers: { cookie: kuki(berhasil, "rolecub_sesi")! } })).data.nama).toBe("Citra");

  // email hanya disimpan untuk pengelola, dan hanya kalau sudah dipastikan Google
  const milik = async () => (await db.select().from(pengguna).where(eq(pengguna.googleSub, `google-${tanda}`)))[0]!.email;
  const izin = async (klaim: object) => (await panggil("/v1/akun/saya", "GET", { headers: { cookie: kuki(await coba(klaim), "rolecub_sesi")! } })).data.pengelola;
  env.ADMIN_EMAIL = ["bos@x.test"];
  expect([await izin({ email: "lain@x.test", email_verified: true }), await milik()]).toEqual([false, null]);
  expect([await izin({ email: "bos@x.test", email_verified: false }), await milik()]).toEqual([false, null]);
  expect([await izin({ email: "Bos@x.test", email_verified: true }), await milik()]).toEqual([true, "bos@x.test"]);
  kiriman.length = 1;

  expect((await coba({}, "state-orang-lain")).headers.get("location")).toBe("/?masuk=gagal");
  expect(kiriman).toHaveLength(1);
  for (const salah of [{ aud: "aplikasi-lain" }, { iss: "https://jahat.test" }, { exp: 1 }]) {
    const res = await coba(salah);
    expect(res.headers.get("location")).toBe("/?masuk=gagal");
    expect(kuki(res, "rolecub_sesi")).toBeUndefined();
  }
});

test("login uji tidak ada di production", async () => {
  env.NODE_ENV = "production";
  expect((await minta("/v1/akun/masuk")).status).toBe(503);
  expect((await minta("/v1/akun/uji")).status).toBe(404);
  expect((await minta("/v1/akun/uji", { method: "POST", body: new URLSearchParams({ nama: "x" }) })).status).toBe(404);
});

test("lowongan mengikuti kriteria masing-masing pengguna", async () => {
  const daftar = async (token: string) => (await panggil("/v1/lowongan", "GET", { token })).data.filter((b: any) => b.perusahaan === tanda);
  expect((await panggil("/v1/kriteria", "GET", { token: ana })).data).toEqual({ kriteria: null });
  expect(await daftar(ana)).toEqual([]);

  await panggil("/v1/kriteria", "PUT", { token: ana, body: kriteria("product designer") });
  expect((await panggil("/v1/kriteria", "PUT", { token: budi, body: kriteria("backend") })).status).toBe(200);
  const [milikAna, ...sisa] = await daftar(ana);
  expect(sisa).toEqual([]);
  expect(milikAna).toMatchObject({ id: id[0], hasil: [{ pencarian: "utama", status: "cocok" }], lamaran: null, sidik: sidik("Isi 1") });
  expect(milikAna.isi).toBeUndefined();
  // "Remote" saja perlu dicek, "Remote, US" gugur
  expect((await daftar(budi)).map((b: any) => [b.id, b.hasil[0].status])).toEqual([[id[1], "cek"]]);

  await panggil("/v1/kriteria", "PUT", { token: budi, body: kriteria("backend", { abaikan_perusahaan: [tanda.toUpperCase()] }) });
  expect(await daftar(budi)).toEqual([]);

  const { data } = await panggil("/v1/lowongan/isi", "POST", { token: ana, body: { id: [id[0], id[2], "tidak-ada"] } });
  expect(data.map((b: any) => b.isi).sort()).toEqual(["Isi 1", "Isi 3"]);
  expect((await panggil(`/v1/lowongan/${id[1]}`, "GET", { token: ana })).data).toMatchObject({ isi: "Isi 2", hasil: [] });

  for (const salah of [{ pencarian: [] }, kriteria("x", { pencarian: [...kriteria("a").pencarian, ...kriteria("b").pencarian] })]) expect((await panggil("/v1/kriteria", "PUT", { token: ana, body: salah })).status).toBe(400);
});

test("lamaran hanya terlihat dan berubah untuk pemiliknya", async () => {
  const alamat = `/v1/lamaran/${id[2]}`;
  const { data } = await panggil(alamat, "PUT", { token: ana, body: { tahap: "dilamar", catatan: "lewat web" } });
  expect(data).toEqual({ tahap: "dilamar", catatan: "lewat web", dilamarPada: hari });
  await panggil(alamat, "PUT", { token: budi, body: { tahap: "disimpan" } });
  // tanggal dari laptop hanya dipakai kalau server belum punya
  expect((await panggil(alamat, "PUT", { token: ana, body: { tahap: "dilamar", catatan: "lewat web", dilamarPada: "2026-01-02" } })).data).toEqual(data);
  expect((await panggil(`/v1/lamaran/${id[1]}`, "PUT", { token: ana, body: { tahap: "interview", dilamarPada: "2026-01-02" } })).data.dilamarPada).toBe("2026-01-02");
  await panggil(`/v1/lamaran/${id[1]}`, "DELETE", { token: ana });
  const lihat = async (token: string) => (await panggil(`/v1/lowongan/${id[2]}`, "GET", { token })).data.lamaran;
  expect(await lihat(ana)).toEqual(data);
  expect(await lihat(budi)).toEqual({ tahap: "disimpan", catatan: "", dilamarPada: null });

  // yang dilacak tetap ada di daftar walau tidak cocok dengan kriteria
  expect((await panggil("/v1/lowongan", "GET", { token: ana })).data.find((b: any) => b.id === id[2])).toMatchObject({ hasil: [], lamaran: { tahap: "dilamar" } });
  await panggil(alamat, "DELETE", { token: budi });
  expect(await lihat(budi)).toBeNull();
  expect(await lihat(ana)).toEqual(data);
});

test("permintaan yang salah ditolak", async () => {
  expect((await panggil(`/v1/lamaran/${id[0]}`, "PUT", { token: ana, body: { tahap: "ngawur" } })).status).toBe(400);
  // disisihkan: tetap dikirim selama lolos saringan, supaya bisa dikembalikan
  const daftarAna = async () => (await panggil("/v1/lowongan", "GET", { token: ana })).data.find((b: any) => b.id === id[0]);
  expect((await panggil(`/v1/lamaran/${id[0]}`, "PUT", { token: ana, body: { tahap: "dilewati" } })).data).toEqual({ tahap: "dilewati", catatan: "", dilamarPada: null });
  expect(await daftarAna()).toMatchObject({ lamaran: { tahap: "dilewati" } });
  await panggil(`/v1/lamaran/${id[0]}`, "DELETE", { token: ana });
  expect((await panggil("/v1/lamaran/tidak-ada", "PUT", { token: ana, body: { tahap: "dilamar" } })).status).toBe(404);
  expect((await panggil("/v1/lowongan/tidak-ada", "GET", { token: ana })).status).toBe(404);
  for (const origin of ["https://jahat.test", "null"]) expect((await panggil(`/v1/lamaran/${id[0]}`, "PUT", { headers: { cookie: `rolecub_sesi=${ana}`, origin }, body: { tahap: "dilamar" } })).status).toBe(403);
});

test("sumber lowongan hanya diatur pengelola, dan diperiksa ke API resminya", async () => {
  env.ADMIN_EMAIL = [`${tanda} bos`];
  const [bos, biasa] = [await masuk("Bos"), await masuk("Biasa")];
  const diminta: string[] = [];
  globalThis.fetch = (async (alamat: string) => {
    diminta.push(alamat);
    if (alamat.includes("tidak-ada")) return new Response("", { status: 404 });
    if (alamat.includes("rusak")) return new Response("", { status: 302, headers: { location: "http://127.0.0.1/" } });
    return Response.json(alamat.includes("workable") ? { jobs: [{ url: "a" }, { url: "a" }, { url: "b" }] } : [{}, {}]);
  }) as unknown as typeof fetch;
  const tambah = (link: string, token = bos) => panggil("/v1/sumber", "POST", { token, body: { link } });
  const punya = (data: any) => data.daftar.filter((s: any) => s.papan.startsWith(tanda)).map((s: any) => `${s.sistem}/${s.papan}`).sort();

  for (const [method, alamat, body] of [["GET", ""], ["POST", "", { link: `https://jobs.lever.co/${tanda}` }], ["POST", "/hapus", { sistem: "lever", papan: tanda }]] as const) expect((await panggil(`/v1/sumber${alamat}`, method, { token: biasa, body })).status).toBe(403);
  expect(diminta).toEqual([]);

  const satu = await tambah(`https://jobs.lever.co/${tanda}/123?x=1`);
  expect([satu.data.jumlah, punya(satu.data)]).toEqual([2, [`lever/${tanda}`]]);
  expect(diminta).toEqual([`https://api.lever.co/v0/postings/${tanda}?mode=json`]);
  expect((await tambah(`jobs.lever.co/${tanda.toUpperCase()}`)).status).toBe(409);
  const dua = await tambah(`apply.workable.com/${tanda}/`);
  expect([dua.data.jumlah, punya(dua.data)]).toEqual([2, [`lever/${tanda}`, `workable/${tanda}`]]);
  for (const [link, status] of [["http://127.0.0.1/x", 400], ["https://jobs.smartrecruiters.com/x", 400], ["javascript:alert(1)", 400], ["", 400], [`jobs.lever.co/${tanda}-tidak-ada`, 400], [`jobs.lever.co/${tanda}-rusak`, 503]] as const) expect([link, (await tambah(link)).status]).toEqual([link, status]);
  expect(diminta.every((a) => a.startsWith("https://api.lever.co/") || a.startsWith("https://apply.workable.com/api/"))).toBe(true);

  const { data } = await panggil("/v1/sumber/hapus", "POST", { token: bos, body: { sistem: "workable", papan: tanda } });
  expect(punya(data)).toEqual([`lever/${tanda}`]);
  // dihapus dari ADMIN_EMAIL: langsung kehilangan izin tanpa keluar dulu
  env.ADMIN_EMAIL = [];
  expect((await panggil("/v1/sumber", "GET", { token: bos })).status).toBe(403);
});

test("percobaan masuk dibatasi per alamat", async () => {
  const status: number[] = [];
  for (let i = 0; i < 31; i++) status.push((await app.request("/v1/akun/masuk", { headers: { "x-forwarded-for": "10.9.9.9" } })).status);
  expect(status.slice(0, 30).every((s) => s === 302)).toBe(true);
  expect(status[30]).toBe(429);
});

test("hapus akun ikut menghapus sesi dan lamarannya, bukan lowongannya", async () => {
  const token = await masuk("Dewi");
  const { data } = await panggil("/v1/akun/saya", "GET", { token });
  await panggil(`/v1/lamaran/${id[0]}`, "PUT", { token, body: { tahap: "disimpan" } });
  expect((await panggil("/v1/akun/saya", "DELETE", { token })).status).toBeLessThan(300);
  expect((await panggil("/v1/akun/saya", "GET", { token })).status).toBe(401);
  expect(await db.$count(sesi, eq(sesi.penggunaId, data.id))).toBe(0);
  expect(await db.$count(lamaran, eq(lamaran.penggunaId, data.id))).toBe(0);
  expect(await db.$count(lowongan, eq(lowongan.id, id[0]!))).toBe(1);
});

test("pengambilan memperbarui lowongan dan membersihkan yang lama, kecuali yang dilacak", async () => {
  // dibatalkan di akhir, supaya data asli di database tidak ikut terhapus
  const uji = db.transaction(async (tx) => {
    const semua = async () => (await tx.select().from(lowongan).where(inArray(lowongan.id, id))).sort((a, b) => id.indexOf(a.id) - id.indexOf(b.id));
    await simpanLowongan(tx, [baris(1, { judul: "Lama" }), baris(1, { judul: "Baru", isi: "Isi baru\0", pertama: "2030-01-01" })]);
    expect((await semua())[0]).toMatchObject({ judul: "Baru", isi: "Isi baru", sidik: sidik("Isi baru"), pertama: hari, bentuk: null, tenggat: null });

    await tx.update(lowongan).set({ terakhir: "2020-01-01" }).where(inArray(lowongan.id, [id[1]!, id[2]!]));
    await tx.insert(lamaran).values({ penggunaId: (await tx.select({ id: lamaran.penggunaId }).from(lamaran).where(eq(lamaran.lowonganId, id[2]!)))[0]!.id, lowonganId: id[1]!, tahap: "dilewati" });
    await selesaikan(tx, hari);
    // nomor 3 dilacak Ana; yang hanya disisihkan tidak menahan nomor 2
    expect((await semua()).map((b) => b.id)).toEqual([id[0]!, id[2]!]);
    tx.rollback();
  });
  await expect(uji).rejects.toBeInstanceOf(TransactionRollbackError);
  expect(() => baris(1, { link: "javascript:alert(1)" })).toThrow();
});

test("browser yang menyambung dan putus beruntun tidak mematikan server", async () => {
  for (let i = 0; i < 40; i++) {
    const ws = new WebSocket(`ws://localhost:${server.port}/v1/radar/ws`);
    await new Promise((selesai, gagal) => ((ws.onopen = selesai), (ws.onerror = gagal)));
    ws.close();
  }
  await Bun.sleep(300);
  expect((await panggil("/v1/radar")).status).toBe(200);
});

test("antrean: kemajuan disiarkan, mulai ganda ditolak, yang gagal dijadwalkan ulang dan bisa dimajukan", async () => {
  const radar = container.resolve(RadarService);
  const siaran: any[] = [];
  const ws = new WebSocket(`ws://localhost:${server.port}/v1/radar/ws`);
  ws.onmessage = (pesan) => siaran.push(JSON.parse(String(pesan.data)).data);
  await new Promise((selesai, gagal) => ((ws.onopen = selesai), (ws.onerror = gagal)));
  const tunggu = async (syarat: (s: any) => boolean) => {
    for (let i = 0; i < 150; i++) {
      const ada = siaran.find(syarat);
      if (ada) return ada;
      await Bun.sleep(100);
    }
    throw new Error(`Siaran tidak datang: ${JSON.stringify(siaran)}`);
  };

  await radar.mulai();
  const jalan = await tunggu((s) => s.kemajuan === `hari ${hari} 1`);
  expect(Math.abs(Date.now() - Date.parse(jalan.kabar))).toBeLessThan(10_000);
  expect(jalan.rincian.perusahaan).toEqual({ selesai: 2, total: 9 });
  await expect(radar.mulai()).rejects.toThrow("sedang berjalan");
  const gagal = await tunggu((s) => !s.berjalan && s.gagal);
  expect(gagal.gagal).toBe("internet mati");
  const jeda = Date.parse(gagal.cobaLagi) - Date.now();
  expect(jeda).toBeGreaterThan(55 * 60_000);
  expect(jeda).toBeLessThan(61 * 60_000);

  siaran.length = 0;
  await radar.mulai();
  await tunggu((s) => s.kemajuan === `hari ${hari} 1`);
  ws.close();
  // dari luar tidak bisa dimulai
  expect((await panggil("/v1/radar", "POST")).status).toBe(404);
});

test("jadwal yang tiba selagi pekerja mati dikejar begitu menyala", async () => {
  const semula = { ...env };
  Object.assign(env, { RADAR_OTOMATIS: true, RADAR_ANTREAN: `uji-${crypto.randomUUID()}`, RADAR_JADWAL: "0 0 1 1 *" });
  const logger = container.resolve(Logger);
  const radar = new RadarService(logger);
  const pekerja = new RadarPekerja(db, logger, radar);
  // pengambilan terakhir baru saja, jadi yang mengejar memang karena jadwalnya terlewat
  const [baru] = await db.insert(impor).values({ hari }).returning();
  try {
    await radar.antrean.upsertJobScheduler("harian", { pattern: "* * * * * *" }, { name: "jadwal" });
    await Bun.sleep(1200);
    await pekerja.onInit();
    expect((await radar.status()).berjalan).toBe(true);
    expect(Date.parse((await radar.status()).berikutnya!)).toBeGreaterThan(Date.now());
  } finally {
    // dimatikan selagi masih menyambung membuat ioredis menolak perintah yang tertunda
    await (pekerja as unknown as { pekerja?: Worker }).pekerja?.waitUntilReady();
    await pekerja.onDestroy();
    await radar.antrean.obliterate({ force: true });
    await radar.onDestroy();
    await db.delete(impor).where(eq(impor.id, baru!.id));
    Object.assign(env, semula);
  }
});
