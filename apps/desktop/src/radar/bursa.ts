/** Situs lowongan remote dengan API resmi, dibaca tanpa kunci. Syarat pemakaiannya dicatat di apps/radar/bursa.py. */
import { setTimeout as jeda } from "node:timers/promises";
import type { Bursa } from "@rolecub/core";
import { UA } from "./papan";

/** Pengaman kalau situsnya tidak pernah berkata habis. */
const MAKS = 250;
type Alat = { ambil: (url: string) => Promise<any>; tunggu: (ms: number) => Promise<unknown> };

/** Isi JSON. 429 dan gangguan sesaat diulang sesudah menunggu. */
async function ambilJson(url: string, coba = 4): Promise<any> {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45_000) }).catch((error: Error) => error);
    if (res instanceof Response && res.ok) return res.json();
    const sesaat = res instanceof Error || res.status === 429 || res.status >= 500;
    if (i === coba - 1 || !sesaat) throw res instanceof Error ? res : new Error(String(res.status));
    const tunggu = res instanceof Error ? 0 : Number(res.headers.get("Retry-After"));
    await jeda(tunggu > 0 ? Math.min(tunggu, 120) * 1000 : 5000 * 2 ** i);
  }
}

/** Lowongan mentah, sehalaman demi sehalaman. */
export async function* halaman(sistem: Bursa, { ambil, tunggu }: Alat = { ambil: ambilJson, tunggu: jeda }): AsyncGenerator<unknown[]> {
  if (sistem === "remoteok") {
    yield (await ambil("https://remoteok.com/api")).filter((x: any) => x.position); // yang pertama berisi syarat pemakaian
    return;
  }
  let kursor = "";
  for (let i = 1; i <= MAKS; i++) {
    if (sistem === "himalayas") {
      // seluruh isinya lebih dari 100 ribu, jadi hanya yang terbuka untuk pelamar di Indonesia
      const { jobs } = await ambil(`https://himalayas.app/jobs/api/search?country=ID&sort=recent&page=${i}`);
      if (!jobs.length) return;
      yield jobs;
    } else {
      const d = await ambil(`https://jobicy.com/api/jobs?count=100${kursor && `&cursor=${encodeURIComponent(kursor)}`}`);
      yield d.jobs;
      if (!(kursor = d.nextCursor ?? "")) return;
    }
    await tunggu(300);
  }
}
