/** Alamat yang dipanggil halaman, sama dengan versi server. Dipasang di app://rolecub, jadi tidak ada port yang dibuka. */
import { CV_MAKS_MB, DAFTAR_MODEL, FAKTA_MAKS, MINTA_MAKS, NILAI_MAKS, PERMINTAAN_MAKS, type StatusLamar, TAHAP, TEKS_CV_MAKS } from "@rolecub/core";
import { kriteriaSchema } from "@rolecub/core/kriteria";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Ai } from "./ai/ai";
import type { Akun } from "./akun";
import type { Db } from "./db";
import { Galat } from "./galat";
import type { Gmail } from "./gmail/gmail";
import type { Mcp } from "./mcp/mcp";
import type { Pembaruan } from "./pembaruan";
import { daftar, detail, hapusLamaran, simpanLamaran } from "./lowongan";
import { bacaKriteria } from "./radar/kriteria";
import type { Sumber } from "./radar/radar";
import { hapusUsulan, pastikanUsulan } from "./usulan";

export type Lamar = { status: () => StatusLamar; buka: (id: string) => Promise<void>; isiUlang: () => Promise<void>; tutup: () => void };

const lamaranSchema = z.object({ tahap: z.enum(TAHAP), catatan: z.string().trim().max(5000).default("") });
const berkasSchema = z.object({
  nama: z.string().trim().min(1).max(200),
  berkas: z
    .string()
    .max(Math.ceil((CV_MAKS_MB * 1024 * 1024 * 4) / 3) + 4, `CV paling besar ${CV_MAKS_MB} MB`)
    .refine((b) => b.startsWith("JVBERi0"), "CV harus berupa PDF"),
});
const isiCvSchema = z.object({ fakta: z.string().trim().max(FAKTA_MAKS), teks: z.string().trim().max(TEKS_CV_MAKS).optional() });
const kunciSchema = z.object({ kunci: z.string().trim().regex(/^sk-ant-[\w-]{20,}$/, "API key Claude diawali sk-ant-") });
const nilaiSchema = z.object({ lowongan: z.array(z.string()).min(1).max(NILAI_MAKS) });
const modelSchema = z.object({ nilai: z.enum(DAFTAR_MODEL), tulis: z.enum(DAFTAR_MODEL) }).partial();
const mintaSchema = z.discriminatedUnion("jenis", [
  z.object({ jenis: z.literal("nilai"), lowongan: z.array(z.string()).min(1).max(MINTA_MAKS) }),
  z.object({ jenis: z.literal("pilih") }),
  z.object({ jenis: z.literal("rutin") }),
  z.object({ jenis: z.literal("kriteria") }),
  z.object({ jenis: z.literal("lamar"), id: z.string() }),
  z.object({ jenis: z.literal("surat"), id: z.string(), gaya: z.enum(["singkat", "formal", "terjemah"]) }),
]);
const daftarKata = z.array(z.string().max(200)).max(100);
/** Isi formulir yang belum tentu lengkap. */
const usulanSchema = z.object({
  permintaan: z.string().trim().max(PERMINTAAN_MAKS),
  sekarang: z.object({ nama: z.string().max(40), judul: daftarKata, judul_dikecualikan: daftarKata, bentuk: daftarKata, menerima: daftarKata, umur_maksimal_hari: z.number().nullable() }),
});
const drafSchema = z.object({ surat: z.string().max(20_000), isi: z.array(z.string().max(10_000)).max(200) });
const susulanSchema = z.object({ perihal: z.string().trim().max(300), isi: z.string().max(10_000) });
const kataSchema = z.object({ kata: z.string().trim().min(2, "Nama perusahaannya terlalu pendek").max(80) });

async function badan<S extends z.ZodType>(c: Context, skema: S): Promise<z.infer<S>> {
  const hasil = skema.safeParse(await c.req.json().catch(() => null));
  if (!hasil.success) throw new Galat(400, hasil.error.issues[0]!.message);
  return hasil.data;
}

export function buatApp({ db, sumber, ai, mcp, lamar, gmail, akun, pembaruan }: { db: Db; sumber: Sumber; ai: Ai; mcp: Pick<Mcp, "atur" | "tampilkan" | "pilihJalur" | "minta" | "batal">; lamar: Lamar; gmail: Gmail; akun: Pick<Akun, "status" | "masuk" | "berhenti" | "keluar" | "hapus" | "minta">; pembaruan: Pick<Pembaruan, "status" | "cek" | "pasang"> }) {
  const app = new Hono().basePath("/api/v1");
  const id = (c: Context) => c.req.param("id")!;

  app.get("/lowongan", (c) => c.json(daftar(db)));
  app.get("/lowongan/:id", (c) => c.json(detail(db, id(c))));
  app.put("/lamaran/:id", async (c) => {
    const lamaran = simpanLamaran(db, id(c), await badan(c, lamaranSchema));
    sumber.lamaranBerubah(id(c));
    return c.json(lamaran);
  });
  app.delete("/lamaran/:id", (c) => {
    hapusLamaran(db, id(c));
    sumber.lamaranBerubah(id(c));
    return c.body(null, 204);
  });

  app.get("/kriteria", (c) => c.json({ kriteria: bacaKriteria(db) }));
  app.put("/kriteria", async (c) => {
    await sumber.simpanKriteria(await badan(c, kriteriaSchema));
    // usulan untuk kriteria yang lama tidak berlaku lagi
    ai.kabari();
    return c.json({ kriteria: bacaKriteria(db) });
  });

  app.get("/akun", (c) => c.json(akun.status()));
  app.post("/akun/masuk", async (c) => c.json(await akun.masuk()));
  app.delete("/akun/masuk", (c) => c.json(akun.berhenti()));
  app.delete("/akun/sesi", async (c) => c.json(await akun.keluar()));
  app.delete("/akun/saya", async (c) => c.json(await akun.hapus()));

  // disimpan dan diperiksa di server; di sini hanya diteruskan atas nama akunnya
  app.get("/sumber", async (c) => c.json(await akun.minta("GET", "/sumber")));
  app.post("/sumber", async (c) => c.json(await akun.minta("POST", "/sumber", await badan(c, z.object({ link: z.string().max(500) })))));
  app.post("/sumber/hapus", async (c) => c.json(await akun.minta("POST", "/sumber/hapus", await badan(c, z.object({ sistem: z.string(), papan: z.string() })))));

  app.get("/pembaruan", (c) => c.json(pembaruan.status()));
  app.post("/pembaruan/cek", async (c) => c.json(await pembaruan.cek()));
  app.post("/pembaruan", (c) => {
    if (!pembaruan.status().siap) throw new Galat(409, "Belum ada versi baru yang siap dipasang");
    // sesudah jawabannya terkirim
    setTimeout(() => pembaruan.pasang(), 100);
    return c.body(null, 204);
  });

  app.get("/radar", (c) => c.json(sumber.status()));
  app.post("/radar", (c) => c.json(sumber.mulai(), 202));

  app.get("/ai", (c) => c.json(ai.status()));
  app.put("/ai/kunci", async (c) => c.json(await ai.pasangKunci((await badan(c, kunciSchema)).kunci)));
  app.delete("/ai/kunci", (c) => c.json(ai.hapusKunci()));
  app.put("/ai/cv", async (c) => {
    const { nama, berkas } = await badan(c, berkasSchema);
    return c.json(ai.simpanCv(nama, Buffer.from(berkas, "base64")));
  });
  app.put("/ai/fakta", async (c) => c.json(ai.ubahCv(await badan(c, isiCvSchema))));
  app.delete("/ai/cv", (c) => c.json(ai.hapusCv()));
  app.put("/ai/model", async (c) => c.json(ai.pilihModel(await badan(c, modelSchema))));
  app.post("/ai/hitung", async (c) => c.json(ai.hitung((await badan(c, nilaiSchema)).lowongan)));
  app.post("/ai/nilai", async (c) => c.json(ai.nilai((await badan(c, nilaiSchema)).lowongan), 202));
  app.post("/ai/kriteria", async (c) => {
    const { permintaan, sekarang } = await badan(c, usulanSchema);
    return c.json(await ai.kriteria(permintaan, sekarang));
  });
  app.get("/ai/draf/:id", (c) => c.json({ draf: ai.draf(id(c)) }));
  app.post("/ai/draf/:id", (c) => c.json(ai.susun(id(c)), 202));
  app.put("/ai/draf/:id", async (c) => (ai.ubahDraf(id(c), await badan(c, drafSchema)), c.body(null, 204)));

  app.put("/ai/sambungan", async (c) => c.json(mcp.atur((await badan(c, z.object({ aktif: z.boolean() }))).aktif)));
  app.put("/ai/sambungan/jalur", async (c) => c.json(mcp.pilihJalur((await badan(c, z.object({ utama: z.boolean() }))).utama)));
  app.post("/ai/sambungan/minta", async (c) => c.json(await mcp.minta(await badan(c, mintaSchema))));
  app.delete("/ai/sambungan/minta", (c) => c.json(mcp.batal()));
  app.post("/ai/sambungan/berkas", (c) => (mcp.tampilkan(), c.body(null, 204)));

  // satu-satunya jalan usulan Claude berlaku; tidak ada alat MCP yang sampai ke sini
  app.put("/ai/usulan/:id", async (c) => {
    await sumber.simpanKriteria(pastikanUsulan(db, id(c)).kriteria);
    hapusUsulan(db);
    return c.json(ai.kabari());
  });
  app.delete("/ai/usulan/:id", (c) => {
    pastikanUsulan(db, id(c));
    hapusUsulan(db);
    return c.json(ai.kabari());
  });

  app.post("/ai/susulan/:id", (c) => c.json(ai.susul(id(c)), 202));
  app.put("/ai/susulan/:id", async (c) => (ai.ubahSusulan(id(c), await badan(c, susulanSchema)), c.body(null, 204)));

  app.get("/gmail", (c) => c.json(gmail.status()));
  app.post("/gmail/izin", async (c) => c.json(await gmail.sambung()));
  app.delete("/gmail/izin", (c) => c.json(gmail.berhenti()));
  app.delete("/gmail", async (c) => c.json(await gmail.putuskan()));
  app.post("/gmail/periksa", (c) => c.json(gmail.mulai(), 202));
  app.get("/gmail/email", (c) => c.json(gmail.semua()));
  app.get("/gmail/email/:id", (c) => c.json(gmail.email(id(c))));
  app.put("/gmail/email/:id", async (c) => c.json(gmail.ubahKata(id(c), (await badan(c, kataSchema)).kata)));
  app.post("/gmail/email/:id/tanggapi", (c) => c.json(gmail.tanggapi(id(c))));

  app.get("/lamar", (c) => c.json(lamar.status()));
  app.post("/lamar/ulang", async (c) => (await lamar.isiUlang(), c.body(null, 204)));
  app.post("/lamar/:id", async (c) => (await lamar.buka(id(c)), c.body(null, 204)));
  app.delete("/lamar", (c) => (lamar.tutup(), c.body(null, 204)));

  app.notFound((c) => c.json({ error: { message: "Alamat tidak ditemukan" } }, 404));
  app.onError((error, c) => {
    if (error instanceof Galat) return c.json({ error: { message: error.message } }, error.status);
    console.error(error);
    return c.json({ error: { message: "Terjadi kesalahan di aplikasi" } }, 500);
  });
  return app;
}
