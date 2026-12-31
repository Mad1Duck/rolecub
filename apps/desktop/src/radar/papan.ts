/** Daftar papan lowongan dari indeks publik Common Crawl. Daftarnya luas tetapi tidak lengkap. */
import fs from "node:fs";
import path from "node:path";
import { setTimeout as jeda } from "node:timers/promises";
import { type Papan, papanDari, type Sistem, SITUS, SUBDOMAIN } from "@rolecub/core";

export { API, BERAKHIR, type Papan, papanDari, type Sistem } from "@rolecub/core";

export const UA = { "User-Agent": "rolecub/1.0" };

export class GalatHttp extends Error {
  constructor(readonly kode: number) {
    super(`HTTP ${kode}`);
  }
}

/** Isi halaman, dengan pengulangan. 404 tidak diulang. */
export async function ambilTeks(url: string, coba = 5): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new GalatHttp(res.status);
      return await res.text();
    } catch (error) {
      if (i === coba - 1 || (error instanceof GalatHttp && error.kode === 404)) throw error;
      await jeda(3000 * 2 ** i);
    }
  }
}

/** Utuh atau tidak sama sekali, supaya proses yang mati di tengah jalan tidak meninggalkan halaman terpotong. */
function tulis(berkas: string, isi: string) {
  fs.writeFileSync(`${berkas}.tmp`, isi);
  fs.renameSync(`${berkas}.tmp`, berkas);
}

export const folderIndeks = (data: string) =>
  fs.readdirSync(data, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith("cc_")).map((d) => path.join(data, d.name)).sort();

/** Semua papan dari halaman yang sudah terunduh, termasuk indeks bulan sebelumnya. */
export function daftar(data: string): Papan[] {
  const unik = new Map<string, Papan>();
  for (const folder of folderIndeks(data))
    for (const f of fs.readdirSync(folder).filter((n) => n.endsWith(".txt")).sort())
      for (const baris of fs.readFileSync(path.join(folder, f), "utf-8").split("\n")) {
        const [sistem, nama] = baris.trimEnd().split("\t");
        if (!nama) continue;
        const kunci = `${sistem}\t${nama.toLowerCase()}`;
        if (!unik.has(kunci)) unik.set(kunci, [sistem as Sistem, nama]);
      }
  return [...unik.values()];
}

export type Kemajuan = readonly [selesai: number, total: number];

/** Unduh halaman indeks yang belum ada; `gagal` menampung yang dicoba lagi pada pengambilan berikutnya. */
export async function* lengkapi(data: string, gagal: string[], teks = ambilTeks, tunggu: (ms: number) => Promise<unknown> = jeda): AsyncGenerator<Kemajuan> {
  const indeks = JSON.parse(await teks("https://index.commoncrawl.org/collinfo.json"))[0].id as string;
  const folder = path.join(data, `cc_${indeks}`);
  fs.mkdirSync(folder, { recursive: true });
  const alamat = (host: string) => `https://index.commoncrawl.org/${indeks}-index?url=${SUBDOMAIN.has(host) ? `*.${host}` : `${host}/*`}&output=json&fl=url`;
  const catatan = path.join(folder, "halaman.json");
  const jumlah: Record<string, number> = fs.existsSync(catatan) ? JSON.parse(fs.readFileSync(catatan, "utf-8")) : {};
  for (const host of Object.keys(SITUS)) {
    if (host in jumlah) continue;
    try {
      const { pages } = JSON.parse(await teks(`${alamat(host)}&showNumPages=true`));
      if (typeof pages !== "number") throw new Error("jumlah halaman tidak terbaca");
      jumlah[host] = pages;
      tulis(catatan, JSON.stringify(jumlah));
    } catch (error) {
      gagal.push(`${host}: ${(error as Error).message}`);
    }
  }
  // bergantian antar situs, supaya tiap sistem cepat terwakili
  const semua = Object.entries(jumlah).flatMap(([host, n]) => Array.from({ length: n }, (_, i) => [host, i] as const)).sort((a, b) => a[1] - b[1]);
  const berkas = (host: string, i: number) => path.join(folder, `${host}_${i}.txt`);
  const kurang = semua.filter(([host, i]) => !fs.existsSync(berkas(host, i)));
  let selesai = semua.length - kurang.length;
  yield [selesai, semua.length];
  for (const [host, i] of kurang) {
    let isi: (Papan | null)[];
    try {
      isi = (await teks(`${alamat(host)}&page=${i}`)).split("\n").filter(Boolean).map((b) => papanDari(JSON.parse(b).url));
    } catch (error) {
      // 404 = halaman ini tidak memuat alamat yang cocok
      if (!(error instanceof GalatHttp && error.kode === 404)) {
        gagal.push(`${host} halaman ${i}: ${(error as Error).message}`);
        continue;
      }
      isi = [];
    }
    tulis(berkas(host, i), [...new Set(isi.filter((p) => p !== null).map((p) => p.join("\t")))].sort().join("\n"));
    selesai++;
    yield [selesai, semua.length];
    await tunggu(1000);
  }
}
