import type { DetailLowongan, Lowongan, Ringkasan } from "@loker/core";
import { and, asc, count, countDistinct, desc, eq, exists, getTableColumns, ilike, isNotNull, or, sql } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { env } from "@app/env";
import { hasil, impor, lamaran, lowongan } from "@app/infra/database/schema";
import type { Cari } from "./lowongan.schema";

const { id, perusahaan, judul, lokasi, bentuk, posting, tenggat, link, isi, pertama, terakhir } = getTableColumns(lowongan);

const kolom = {
  id, perusahaan, judul, lokasi, bentuk, posting, tenggat, link,
  hasil: sql<Lowongan["hasil"]>`coalesce((select json_agg(json_build_object('pencarian', h.pencarian, 'status', h.status) order by h.pencarian) from hasil h where h.lowongan_id = ${lowongan}.id), '[]')`,
  kecocokan: sql<Lowongan["kecocokan"]>`(select json_build_object('skor', k.skor, 'ringkas', k.ringkas, 'kuat', k.kuat, 'kurang', k.kurang, 'usang', k.versi is distinct from (select versi from cv where ruang = ${env.AI_RUANG})) from kecocokan k where k.lowongan_id = ${lowongan}.id)`,
  lamaran: { tahap: lamaran.tahap, catatan: lamaran.catatan, dilamarPada: lamaran.dilamarPada },
};

@Injectable([DB])
@Singleton()
export class LowonganService {
  constructor(private db: Db) {}

  async daftar({ pencarian, status, cari, lingkup }: Cari): Promise<Lowongan[]> {
    const saringan = this.db
      .select({ ada: sql`1` })
      .from(hasil)
      .where(and(eq(hasil.lowonganId, lowongan.id), pencarian ? eq(hasil.pencarian, pencarian) : undefined, status ? eq(hasil.status, status) : undefined));
    const pola = cari && `%${cari.replace(/[\\%_]/g, "\\$&")}%`;
    return this.db
      .select(kolom)
      .from(lowongan)
      .leftJoin(lamaran, eq(lamaran.lowonganId, lowongan.id))
      .where(
        and(
          lingkup === "lamaran" ? isNotNull(lamaran.tahap) : undefined,
          lingkup === "hasil" || pencarian || status ? exists(saringan) : undefined,
          lingkup === "semua" ? or(exists(saringan), isNotNull(lamaran.tahap)) : undefined,
          pola ? or(ilike(judul, pola), ilike(perusahaan, pola), ilike(lokasi, pola)) : undefined,
        ),
      )
      .orderBy(lingkup === "lamaran" ? desc(lamaran.updatedAt) : desc(posting), asc(perusahaan), asc(id));
  }

  async detail(kode: string): Promise<DetailLowongan> {
    const [baris] = await this.db.select({ ...kolom, isi, pertama, terakhir }).from(lowongan).leftJoin(lamaran, eq(lamaran.lowonganId, lowongan.id)).where(eq(id, kode));
    if (!baris) throw HttpException.notFound("Lowongan tidak ditemukan");
    return baris;
  }

  async ringkasan(): Promise<Ringkasan> {
    const [status, pencarian, tahap, [impo], contoh, terkirim] = await Promise.all([
      this.db.select({ status: hasil.status, n: countDistinct(hasil.lowonganId) }).from(hasil).groupBy(hasil.status),
      this.db.selectDistinct({ nama: hasil.pencarian }).from(hasil).orderBy(hasil.pencarian),
      this.db.select({ tahap: lamaran.tahap, n: count() }).from(lamaran).groupBy(lamaran.tahap),
      this.db.select({ hari: impor.hari }).from(impor).orderBy(desc(impor.createdAt)).limit(1),
      this.db.$count(lowongan, eq(lowongan.sistem, "contoh")),
      this.db.$count(lamaran, isNotNull(lamaran.dilamarPada)),
    ]);
    const jumlah = Object.fromEntries(status.map((s) => [s.status, s.n]));
    return {
      terakhir: impo?.hari ?? null,
      contoh: contoh > 0,
      cocok: jumlah.cocok ?? 0,
      cek: jumlah.cek ?? 0,
      terkirim,
      pencarian: pencarian.map((p) => p.nama),
      tahap: Object.fromEntries(tahap.map((t) => [t.tahap, t.n])),
    };
  }
}
