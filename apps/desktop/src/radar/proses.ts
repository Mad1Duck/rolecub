/** Berjalan di proses terpisah (utilityProcess), supaya jendelanya tidak tersendat selagi mengambil lowongan. */
import path from "node:path";
import type { RincianRadar } from "@rolecub/core";
import { bukaDb } from "../db";
import { bacaKriteria } from "./kriteria";
import { Pengambil } from "./pengambil";

export type PesanRadar = { kemajuan: string; rincian?: RincianRadar } | { tersimpan: number } | { selesai: true; catatan: string[] } | { gagal: string };

const kirim = (pesan: PesanRadar) => process.parentPort.postMessage(pesan);

process.parentPort.once("message", async ({ data: { folder, hari } }: { data: { folder: string; hari: string } }) => {
  try {
    const db = bukaDb(path.join(folder, "rolecub.db"));
    const catatan = await new Pengambil(db, path.join(folder, "indeks"), () => bacaKriteria(db)!, hari, kirim).jalan();
    kirim({ selesai: true, catatan });
  } catch (error) {
    kirim({ gagal: (error as Error).message });
  }
});
