/** Memakai server Claude tiruan dan ruang AI sendiri: tanpa biaya, dan CV yang tersimpan tidak tersentuh. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { Queue } from "bullmq";
import { eq, inArray } from "drizzle-orm";
import { container } from "hono-forge";
import { env } from "../src/env";

const permintaan: any[] = [];
let balas: (isi: any) => Response;
const claude = Bun.serve({
  port: 0,
  async fetch(req) {
    const isi = await req.json();
    permintaan.push({ isi, kunci: req.headers.get("authorization") });
    return balas(isi);
  },
});
const jawab = (data: unknown, stop_reason = "end_turn") =>
  Response.json({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text: JSON.stringify(data) }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });

process.env.ANTHROPIC_BASE_URL = `http://localhost:${claude.port}`;
env.ANTHROPIC_API_KEY = "uji";
env.AI_RUANG = `uji-${crypto.randomUUID()}`;
env.RADAR_ANTREAN = env.AI_RUANG;

const { createApp } = await import("../src/app");
const { db } = await import("../src/infra/database/client");
const { cv, draf, kecocokan, lowongan } = await import("../src/infra/database/schema");
const { pasangkan } = await import("../src/modules/ai/claude");
const { uraikan } = await import("../src/modules/ai/formulir");
const app = await createApp();
let id: string[] = [];
const PDF = Buffer.from("%PDF-1.4 uji").toString("base64");

async function panggil(alamat: string, method = "GET", body?: unknown) {
  const res = await app.request(`/v1${alamat}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const teks = await res.text();
  return { status: res.status, data: (teks ? JSON.parse(teks) : null) as any };
}
async function tenang() {
  for (let i = 0; i < 100; i++) {
    const { data } = await panggil("/ai");
    if (!data.menilai.length && !data.menyusun.length) return data;
    await Bun.sleep(50);
  }
  throw new Error("Pekerjaan AI tidak selesai");
}

beforeAll(async () => {
  const dasar = { sistem: "ashby", perusahaan: env.AI_RUANG, lokasi: "Remote", posting: "2026-12-20", pertama: "2026-12-20", terakhir: "2026-12-30", isi: "Butuh React" };
  id = (await db.insert(lowongan).values([1, 2].map((n) => ({ ...dasar, link: `https://a.test/${env.AI_RUANG}/${n}`, judul: `Uji ${n}` }))).returning({ id: lowongan.id })).map((b) => b.id);
});
afterAll(async () => {
  await db.delete(lowongan).where(inArray(lowongan.id, id));
  await db.delete(cv).where(eq(cv.ruang, env.AI_RUANG));
  await container.shutdown();
  for (const nama of [`ai-${env.AI_RUANG}`, env.RADAR_ANTREAN]) {
    const antrean = new Queue(nama, { connection: { url: env.REDIS_URL } });
    await antrean.obliterate({ force: true });
    await antrean.close();
  }
  claude.stop(true);
});

test("CV wajib ada dan harus PDF", async () => {
  expect((await panggil("/ai/nilai", "POST", { lowongan: id })).status).toBe(409);
  expect((await panggil("/ai/cv", "PUT", { nama: "cv.docx", berkas: Buffer.from("PK bukan pdf").toString("base64") })).status).toBe(400);
  expect((await panggil("/ai/cv", "PUT", { nama: "cv.pdf", berkas: PDF })).data).toMatchObject({ siap: true, cv: { nama: "cv.pdf", fakta: "" } });
  expect((await panggil("/ai/fakta", "PUT", { fakta: "Bisa mulai Februari" })).data.cv.fakta).toBe("Bisa mulai Februari");
});

test("kecocokan dinilai sekali per CV, dan ditandai usang saat CV diganti", async () => {
  balas = () => jawab({ skor: 140, ringkas: " Cocok ", kuat: ["React", ""], kurang: [] });
  await panggil("/ai/nilai", "POST", { lowongan: id });
  expect((await tenang()).gagal).toEqual([]);
  expect(permintaan).toHaveLength(2);
  const { isi, kunci } = permintaan[0];
  expect(kunci).toBe("Bearer uji");
  expect(isi.messages[0].content[0].source.data).toBe(PDF);
  expect(isi.messages[0].content[1].text).toContain("Bisa mulai Februari");
  const ambil = async () => (await panggil(`/lowongan/${id[0]}`)).data.kecocokan;
  expect(await ambil()).toEqual({ skor: 100, ringkas: "Cocok", kuat: ["React"], kurang: [], usang: false });

  await panggil("/ai/nilai", "POST", { lowongan: id });
  await tenang();
  expect(permintaan).toHaveLength(2);

  await panggil("/ai/cv", "PUT", { nama: "baru.pdf", berkas: Buffer.from("%PDF-1.4 baru").toString("base64") });
  expect((await ambil()).usang).toBe(true);
  expect((await panggil("/ai")).data.cv.fakta).toBe("Bisa mulai Februari");
});

test("draf disusun, disunting, dan kegagalannya terlihat lalu bisa diulang", async () => {
  const alamat = `/ai/draf/${id[0]}`;
  expect((await panggil(alamat)).data.draf).toBeNull();
  balas = () => Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status: 401 });
  await panggil(alamat, "POST");
  expect((await tenang()).gagal).toEqual([{ jenis: "draf", id: id[0], pesan: "API key Claude ditolak. Periksa ANTHROPIC_API_KEY." }]);

  balas = () => jawab({}, "schema_enforcement_failed");
  await panggil(alamat, "POST");
  expect((await tenang()).gagal[0].pesan).toContain("Coba lagi");

  balas = () => jawab({ surat: "Halo", jawaban: [] });
  await panggil(alamat, "POST");
  expect((await tenang()).gagal).toEqual([]);
  expect((await panggil(alamat)).data.draf).toEqual({ surat: "Halo", jawaban: [], formulir: false, usang: false });
  expect((await panggil(alamat, "PUT", { surat: "Halo lagi", isi: [] })).status).toBeLessThan(300);
  expect((await panggil(alamat, "PUT", { surat: "x", isi: ["lebih"] })).status).toBe(409);
  expect((await panggil(alamat)).data.draf.surat).toBe("Halo lagi");
  expect(await db.$count(draf, eq(draf.lowonganId, id[0]!))).toBe(1);
  expect(await db.$count(kecocokan, inArray(kecocokan.lowonganId, id))).toBe(2);
});

test("formulir Greenhouse: berkas, isian tersembunyi, dan data sensitif dilewati", () => {
  const f = (label: string, name: string, type: string, values: string[] = []) => ({ label, required: true, fields: [{ name, type, values: values.map((v, i) => ({ label: v, value: i })) }] });
  const data = {
    questions: [f("Email", "email", "input_text"), { label: "Resume/CV", required: true, fields: [{ name: "resume", type: "input_file", values: [] }, { name: "resume_text", type: "textarea", values: [] }] }, f("Sumber", "q1", "multi_value_single_select", ["LinkedIn", "Lain"])],
    location_questions: [f("Latitude", "latitude", "input_hidden")],
    compliance: [{ questions: [f("VeteranStatus", "v", "multi_value_single_select")] }],
  };
  expect(uraikan(data)).toEqual([
    { label: "Email", wajib: true, pilihan: [], banyak: false },
    { label: "Sumber", wajib: true, pilihan: ["LinkedIn", "Lain"], banyak: false },
  ]);
  const pilih = { label: "Sumber", wajib: true, pilihan: ["LinkedIn", "Lain"], banyak: false };
  expect(pasangkan(pilih, { isi: "LinkedIn", tanya: "" })).toMatchObject({ isi: "LinkedIn", tanya: "" });
  expect(pasangkan(pilih, { isi: "Teman", tanya: "" })).toMatchObject({ isi: "", tanya: "Perlu kamu jawab sendiri." });
  expect(pasangkan({ ...pilih, banyak: true }, { isi: "Lain\nLinkedIn", tanya: "" }).isi).toBe("Lain\nLinkedIn");
  expect(pasangkan(pilih, undefined).tanya).toBe("Perlu kamu jawab sendiri.");
});
