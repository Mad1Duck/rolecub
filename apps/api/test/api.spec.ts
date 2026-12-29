/** Butuh Redis dan Postgres yang sudah dimigrasi: `bun run infra:up && bun run db:migrate`. Data yang ada tidak diubah. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { hariIni } from "@loker/core";
import { eq, inArray, TransactionRollbackError } from "drizzle-orm";
import { Queue } from "bullmq";
import { websocket } from "hono/bun";
import { container } from "hono-forge";
import { createApp } from "../src/app";
import { env } from "../src/env";
import { db } from "../src/infra/database/client";
import { hasil, lamaran, lowongan } from "../src/infra/database/schema";
import { type Baris, gantiHasil, keluaranSchema, tambahHasil } from "../src/infra/radar";
import { RadarPekerja } from "../src/modules/radar/radar.pekerja";

// antrean sendiri dan program tiruan yang selalu gagal, jadi hasil asli di database tidak tersentuh
env.RADAR_OTOMATIS = false;
env.RADAR_ANTREAN = `uji-${crypto.randomUUID()}`;
env.RADAR_DIR = mkdtempSync(path.join(tmpdir(), "radar-"));
writeFileSync(
  path.join(env.RADAR_DIR, "radar.py"),
  `import json, sys, time
print(json.dumps({"kemajuan": "hari " + sys.argv[-1]}), flush=True)
time.sleep(1.5)
raise SystemExit("internet mati")`,
);
container.resolve(RadarPekerja);
const app = await createApp();
const server = Bun.serve({ port: 0, fetch: app.fetch, websocket });
const tanda = `uji-${crypto.randomUUID()}`;
const dasar = { sistem: "ashby", perusahaan: tanda, lokasi: "Remote, Global", posting: "2026-12-20", pertama: "2026-12-20", terakhir: "2026-12-30" };
let id: string[] = [];

async function panggil(alamat: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
  const res = await app.request(alamat, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const teks = await res.text();
  return { status: res.status, data: (teks ? JSON.parse(teks) : null) as any };
}

beforeAll(async () => {
  const baris = await db.insert(lowongan).values([
    { ...dasar, link: `https://a.test/${tanda}/1`, judul: "Product Designer 100%" },
    { ...dasar, link: `https://a.test/${tanda}/2`, judul: "Backend Engineer" },
    { ...dasar, link: `https://a.test/${tanda}/3`, judul: "Sudah tidak tersaring" },
  ]).returning({ id: lowongan.id });
  id = baris.map((b) => b.id);
  await db.insert(hasil).values([
    { lowonganId: id[0]!, pencarian: `${tanda}`.slice(0, 30), status: "cocok" },
    { lowonganId: id[1]!, pencarian: "engineer", status: "cek" },
  ]);
});

afterAll(async () => {
  await db.delete(lamaran).where(inArray(lamaran.lowonganId, id));
  await db.delete(lowongan).where(inArray(lowongan.id, id));
  server.stop(true);
  await container.shutdown();
  const antrean = new Queue(env.RADAR_ANTREAN, { connection: { url: env.REDIS_URL } });
  await antrean.obliterate({ force: true });
  await antrean.close();
  rmSync(env.RADAR_DIR, { recursive: true, force: true });
});

test("daftar disaring menurut pencarian, status, dan kata", async () => {
  const judul = async (q: string) => (await panggil(`/v1/lowongan?cari=${tanda}${q}`)).data.map((b: any) => b.judul).sort();
  expect(await judul("")).toEqual(["Backend Engineer", "Product Designer 100%"]);
  expect(await judul("&status=cek")).toEqual(["Backend Engineer"]);
  expect(await judul(`&pencarian=${tanda.slice(0, 30)}`)).toEqual(["Product Designer 100%"]);
  // % dan _ dicari apa adanya, bukan sebagai pola
  expect((await panggil(`/v1/lowongan?cari=${encodeURIComponent("Designer 100%")}`)).data.some((b: any) => b.id === id[0])).toBe(true);
  expect((await panggil(`/v1/lowongan?cari=${encodeURIComponent("Backend_Engineer")}`)).data.some((b: any) => b.id === id[1])).toBe(false);
  expect((await panggil("/v1/lowongan?status=ngawur")).status).toBe(400);
});

test("lamaran disimpan, diubah, dan dihapus", async () => {
  const alamat = `/v1/lamaran/${id[2]}`;
  const { data } = await panggil(alamat, "PUT", { tahap: "dilamar", catatan: "lewat web" });
  expect(data).toMatchObject({ tahap: "dilamar", catatan: "lewat web" });
  expect(data.dilamarPada).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect((await panggil(alamat, "PUT", { tahap: "interview" })).data.dilamarPada).toBe(data.dilamarPada);

  // yang dilamar tetap terlihat walau sudah hilang dari hasil saringan
  const dilacak = (await panggil(`/v1/lowongan?lingkup=lamaran&cari=${tanda}`)).data;
  expect(dilacak).toHaveLength(1);
  expect((await panggil(`/v1/lowongan?lingkup=semua&cari=${tanda}`)).data).toHaveLength(3);
  expect(dilacak[0]).toMatchObject({ id: id[2], hasil: [], lamaran: { tahap: "interview" } });

  expect((await panggil(alamat, "DELETE")).status).toBeLessThan(300);
  expect((await panggil(`/v1/lowongan/${id[2]}`)).data.lamaran).toBeNull();
});

test("permintaan yang salah ditolak", async () => {
  expect((await panggil(`/v1/lamaran/${id[0]}`, "PUT", { tahap: "ngawur" })).status).toBe(400);
  expect((await panggil(`/v1/lamaran/${crypto.randomUUID()}`, "PUT", { tahap: "dilamar" })).status).toBe(404);
  expect((await panggil(`/v1/lowongan/${crypto.randomUUID()}`)).status).toBe(404);
  expect((await panggil(`/v1/lamaran/${id[0]}`, "PUT", { tahap: "dilamar" }, { origin: "https://jahat.test", host: "localhost" })).status).toBe(403);
});

test("hasil ditambah bertahap, diganti di akhir, dan lamaran dipertahankan", async () => {
  const baris = (nomor: number, pencarian: string) =>
    keluaranSchema.parse({ hasil: [{ pencarian, status: "cocok", sistem: "ashby", perusahaan: "x", judul: `Baru ${nomor}`, lokasi: "Global", bentuk: "", posting: "2026-12-21", tenggat: "", pertama: "2026-12-21", terakhir: "2026-12-30", link: `https://a.test/${tanda}/${nomor}`, isi: "Isi" }] }) as { hasil: Baris[] };
  // dibatalkan di akhir, supaya hasil asli di database tidak terganti
  const uji = db.transaction(async (tx) => {
    const milik = async () => (await tx.select().from(hasil).where(inArray(hasil.lowonganId, id))).map((h) => `${id.indexOf(h.lowonganId)} ${h.pencarian}`).sort();
    const awal = await milik();
    await tx.insert(lamaran).values({ lowonganId: id[1]!, tahap: "disimpan" });

    await tambahHasil(tx, [...baris(1, "uiux").hasil, ...baris(1, "engineer").hasil]);
    await tambahHasil(tx, baris(1, "uiux").hasil);
    expect(await milik()).toEqual([...awal, "0 engineer", "0 uiux"].sort());
    expect((await tx.select().from(lowongan).where(eq(lowongan.id, id[0]!)))[0]).toMatchObject({ judul: "Baru 1", bentuk: null, tenggat: null });

    await gantiHasil(tx, { hari: "2026-12-30", hasil: baris(1, "uiux").hasil });
    expect(await tx.$count(hasil)).toBe(1);
    expect(await milik()).toEqual(["0 uiux"]);
    expect(await tx.$count(lamaran, eq(lamaran.lowonganId, id[1]!))).toBe(1);
    tx.rollback();
  });
  await expect(uji).rejects.toBeInstanceOf(TransactionRollbackError);
  expect(() => keluaranSchema.parse({ hasil: [{ ...baris(1, "x").hasil[0], link: "javascript:alert(1)" }] })).toThrow();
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

test("antrean: kemajuan disiarkan, klik ganda ditolak, yang gagal dijadwalkan ulang dan bisa dimajukan", async () => {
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

  expect((await panggil("/v1/radar", "POST")).status).toBe(202);
  await tunggu((s) => s.kemajuan === `hari ${hariIni()}`);
  expect((await panggil("/v1/radar", "POST")).status).toBe(409);
  const gagal = await tunggu((s) => !s.berjalan && s.gagal);
  expect(gagal.gagal).toBe("internet mati");
  const jeda = Date.parse(gagal.cobaLagi) - Date.now();
  expect(jeda).toBeGreaterThan(55 * 60_000);
  expect(jeda).toBeLessThan(61 * 60_000);

  siaran.length = 0;
  expect((await panggil("/v1/radar", "POST")).status).toBe(202);
  await tunggu((s) => s.kemajuan === `hari ${hariIni()}`);
  ws.close();
});
