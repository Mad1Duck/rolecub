/** Dijalankan aplikasi Claude. Meneruskan panggilannya ke Rolecub yang sedang terbuka; stdout hanya untuk protokol MCP. */
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { daftarAlat, PETUNJUK } from "./alat";
import { BERKAS_JALUR, type Jalur, type Jawaban, type Permintaan } from "./jalur";

const DATA = process.env.ROLECUB_DATA || path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Rolecub");
const BATAS = 60_000;
const TUTUP = "Rolecub belum terbuka, atau sambungannya belum dinyalakan. Minta pengguna membuka Rolecub, lalu menyalakan Aplikasi Claude di panel CV.";

async function minta(alat: string | null, isi?: unknown): Promise<unknown> {
  let jalur: Jalur;
  try {
    jalur = JSON.parse(fs.readFileSync(path.join(DATA, BERKAS_JALUR), "utf-8"));
  } catch {
    throw new Error(TUTUP);
  }
  const teks = await new Promise<string>((selesai, gagal) => {
    let masuk = "";
    const soket = net.connect(jalur.pipa, () => soket.write(`${JSON.stringify({ token: jalur.token, alat, isi } satisfies Permintaan)}\n`));
    soket.setEncoding("utf-8").setTimeout(BATAS, () => soket.destroy(new Error("Rolecub terlalu lama menjawab. Coba lagi.")));
    soket.on("data", (d) => (masuk += d));
    soket.on("end", () => selesai(masuk));
    soket.on("error", (error: NodeJS.ErrnoException) => gagal(error.code ? new Error(TUTUP) : error));
  });
  if (!teks) throw new Error(TUTUP);
  const jawaban = JSON.parse(teks) as Jawaban;
  if ("galat" in jawaban) throw new Error(jawaban.galat);
  return jawaban.hasil;
}

const server = new Server({ name: "rolecub", title: "Rolecub", version: process.env.ROLECUB_VERSI ?? "0.0.0" }, { capabilities: { tools: {} }, instructions: PETUNJUK });
// daftar dari aplikasi bisa lebih baru daripada jembatan yang terpasang
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: (await minta(null).catch(daftarAlat)) as ReturnType<typeof daftarAlat> as never }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    return { content: [{ type: "text", text: String(await minta(params.name, params.arguments ?? {})) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: (error as Error).message }] };
  }
});
void server.connect(new StdioServerTransport());
