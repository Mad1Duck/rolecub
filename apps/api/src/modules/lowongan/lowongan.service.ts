import { type DetailLowongan, hariIni, type IsiLowongan, type Lamaran, type LowonganServer, saringSemua, tanpaKembar } from "@rolecub/core";
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { impor, lamaran, lowongan } from "@app/infra/database/schema";
import { KriteriaService } from "@app/modules/kriteria/kriteria.service";

const { isi: _, ...ringan } = getTableColumns(lowongan);
const milik = { tahap: lamaran.tahap, catatan: lamaran.catatan, dilamarPada: lamaran.dilamarPada };

@Injectable([DB, KriteriaService])
@Singleton()
export class LowonganService {
  constructor(private db: Db, private kriteria: KriteriaService) {}

  private lamaranMilik = (penggunaId: string) => and(eq(lamaran.lowonganId, lowongan.id), eq(lamaran.penggunaId, penggunaId));

  async daftar(penggunaId: string): Promise<LowonganServer[]> {
    const kriteria = await this.kriteria.baca(penggunaId);
    // masih buka = terlihat pada pengambilan terakhir yang selesai, atau pada yang sedang berjalan
    const terakhir = this.db.select({ hari: impor.hari }).from(impor).orderBy(desc(impor.dibuat)).limit(1);
    const buka = gte(lowongan.terakhir, sql`coalesce((${terakhir}), '-infinity'::date)`);
    const baris = await this.db
      .select({ ...ringan, buka: sql<boolean>`${buka}`, lamaran: milik })
      .from(lowongan)
      .leftJoin(lamaran, this.lamaranMilik(penggunaId))
      .where(or(kriteria ? buka : undefined, isNotNull(lamaran.tahap)))
      .orderBy(desc(lowongan.posting), asc(lowongan.perusahaan), asc(lowongan.id));
    const hari = hariIni();
    const tampil = baris
      .map(({ buka, ...b }) => ({ ...b, lamaran: b.lamaran as Lamaran | null, kecocokan: null, hasil: kriteria && buka ? saringSemua({ ...b, remote: true }, kriteria, hari) : [] }))
      // yang disisihkan hanya perlu diingat selama masih lolos saringan
      .filter((b) => (b.lamaran && b.lamaran.tahap !== "dilewati") || b.hasil.length);
    return tanpaKembar(tampil);
  }

  isi(id: string[]): Promise<IsiLowongan[]> {
    return this.db.select({ id: lowongan.id, isi: lowongan.isi }).from(lowongan).where(inArray(lowongan.id, id));
  }

  async detail(penggunaId: string, id: string): Promise<DetailLowongan> {
    const [baris] = await this.db.select({ ...getTableColumns(lowongan), lamaran: milik }).from(lowongan).leftJoin(lamaran, this.lamaranMilik(penggunaId)).where(eq(lowongan.id, id));
    if (!baris) throw HttpException.notFound("Lowongan tidak ditemukan");
    const kriteria = await this.kriteria.baca(penggunaId);
    return { ...baris, kecocokan: null, hasil: kriteria ? saringSemua({ ...baris, remote: true }, kriteria, hariIni()) : [] };
  }
}
