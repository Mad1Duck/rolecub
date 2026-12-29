/** Berjalan di proses terpisah (utilityProcess), supaya jendelanya tidak tersendat selagi mengambil lowongan. */
import fs from "node:fs";
import path from "node:path";
import { bukaDb } from "../db";
import { bacaKriteria } from "./kriteria";
import { Pengambil } from "./pengambil";

export type PesanRadar = { kemajuan: string } | { tersimpan: number } | { selesai: true; catatan: string[] } | { gagal: string };

const kirim = (pesan: PesanRadar) => process.parentPort.postMessage(pesan);

process.parentPort.once("message", async ({ data: { folder, hari } }: { data: { folder: string; hari: string } }) => {
  try {
    const atur = bacaKriteria(fs.readFileSync(path.join(folder, "loker.toml"), "utf-8"));
    const catatan = await new Pengambil(bukaDb(path.join(folder, "loker.db")), path.join(folder, "indeks"), atur, hari, kirim).jalan();
    kirim({ selesai: true, catatan });
  } catch (error) {
    kirim({ gagal: (error as Error).message });
  }
});
