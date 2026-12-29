import { hariIni, type Lamaran, type Tahap, tanggalLamar } from "@loker/core";
import { eq } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { lamaran, lowongan } from "@app/infra/database/schema";

@Injectable([DB])
@Singleton()
export class LamaranService {
  constructor(private db: Db) {}

  async simpan(lowonganId: string, isi: { tahap: Tahap; catatan: string }): Promise<Lamaran> {
    return this.db.transaction(async (tx) => {
      const [ada] = await tx.select({ id: lowongan.id }).from(lowongan).where(eq(lowongan.id, lowonganId)).for("update");
      if (!ada) throw HttpException.notFound("Lowongan tidak ditemukan");
      const [lama] = await tx.select().from(lamaran).where(eq(lamaran.lowonganId, lowonganId));
      const nilai = { ...isi, dilamarPada: tanggalLamar(isi.tahap, lama?.dilamarPada ?? null, hariIni()), updatedAt: new Date() };
      const [baru] = await tx
        .insert(lamaran)
        .values({ lowonganId, ...nilai })
        .onConflictDoUpdate({ target: lamaran.lowonganId, set: nilai })
        .returning({ tahap: lamaran.tahap, catatan: lamaran.catatan, dilamarPada: lamaran.dilamarPada });
      return baru!;
    });
  }

  async hapus(lowonganId: string) {
    await this.db.delete(lamaran).where(eq(lamaran.lowonganId, lowonganId));
  }
}
