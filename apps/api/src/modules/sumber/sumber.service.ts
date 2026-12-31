import { alamatApi, BERAKHIR, hariIni, NAMA_SISTEM, type Papan, papanDari, type Sistem, type Sumber, SUMBER_MAKS } from "@rolecub/core";
import { and, desc, eq, sql } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { sumber } from "@app/infra/database/schema";

const DIDUKUNG = "Greenhouse, Lever, Ashby, Workable, atau Recruitee";

@Injectable([DB])
@Singleton()
export class SumberService {
  constructor(private db: Db) {}

  async daftar(): Promise<Sumber[]> {
    const baris = await this.db.select().from(sumber).orderBy(desc(sumber.dibuat), sumber.papan);
    return baris.map((b) => ({ ...b, dibuat: b.dibuat.toISOString() }));
  }

  /** Alamatnya selalu API resmi sistem itu, bukan link yang ditempel, jadi server tidak bisa disuruh membuka alamat lain. */
  private async hitung(papan: Papan): Promise<number> {
    const res = await fetch(alamatApi(papan), { headers: { "User-Agent": "rolecub/1.0" }, redirect: "manual", signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.status === 404) throw HttpException.badRequest(`Perusahaan "${papan[1]}" tidak ditemukan di ${NAMA_SISTEM[papan[0]]}`);
    const isi = res?.ok ? ((await res.json().catch(() => null)) as any) : null;
    const daftar = Array.isArray(isi) ? isi : (isi?.jobs ?? isi?.offers);
    if (!Array.isArray(daftar)) throw HttpException.serviceUnavailable(`${NAMA_SISTEM[papan[0]]} belum bisa dihubungi. Coba lagi nanti.`);
    // Workable mengirim satu baris per lokasi
    return papan[0] === "workable" ? new Set(daftar.map((x) => x.url)).size : daftar.length;
  }

  async tambah(link: string) {
    const papan = papanDari(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    if (!papan) throw HttpException.badRequest(`Link ini tidak dikenali. Pakai link halaman karier di ${DIDUKUNG}.`);
    const [sistem, nama] = papan;
    if (hariIni() >= (BERAKHIR[sistem] ?? "9999")) throw HttpException.badRequest(`${NAMA_SISTEM[sistem]} tidak bisa dibaca lagi tanpa token dari perusahaannya`);
    const ada = await this.db.$count(sumber, and(eq(sumber.sistem, sistem), eq(sql`lower(${sumber.papan})`, nama.toLowerCase())));
    if (ada) throw HttpException.conflict("Perusahaan ini sudah ada di daftar");
    if ((await this.db.$count(sumber)) >= SUMBER_MAKS) throw HttpException.badRequest(`Paling banyak ${SUMBER_MAKS} perusahaan`);
    const jumlah = await this.hitung(papan);
    await this.db.insert(sumber).values({ sistem, papan: nama }).onConflictDoNothing();
    return { jumlah, daftar: await this.daftar() };
  }

  async hapus(sistem: string, papan: string) {
    await this.db.delete(sumber).where(and(eq(sumber.sistem, sistem as Sistem), eq(sumber.papan, papan)));
    return { daftar: await this.daftar() };
  }
}
