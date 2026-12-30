import { hariIni, type Lamaran, type Tahap, tanggalLamar } from "@rolecub/core";
import { and, eq } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { lamaran, lowongan } from "@app/infra/database/schema";

const milik = (penggunaId: string, lowonganId: string) => and(eq(lamaran.penggunaId, penggunaId), eq(lamaran.lowonganId, lowonganId));

@Injectable([DB])
@Singleton()
export class LamaranService {
  constructor(private db: Db) {}

  async simpan(penggunaId: string, lowonganId: string, { tahap, catatan, dilamarPada }: { tahap: Tahap; catatan: string; dilamarPada?: string | null }): Promise<Lamaran> {
    return this.db.transaction(async (tx) => {
      // dikunci supaya lowongannya tidak terhapus oleh pengambilan yang sedang selesai
      const [ada] = await tx.select({ id: lowongan.id }).from(lowongan).where(eq(lowongan.id, lowonganId)).for("share");
      if (!ada) throw HttpException.notFound("Lowongan tidak ditemukan");
      const [lama] = await tx.select().from(lamaran).where(milik(penggunaId, lowonganId));
      const nilai = { tahap, catatan, dilamarPada: tanggalLamar(tahap, lama?.dilamarPada ?? dilamarPada ?? null, hariIni()), diubah: new Date() };
      const [baru] = await tx
        .insert(lamaran)
        .values({ penggunaId, lowonganId, ...nilai })
        .onConflictDoUpdate({ target: [lamaran.penggunaId, lamaran.lowonganId], set: nilai })
        .returning({ tahap: lamaran.tahap, catatan: lamaran.catatan, dilamarPada: lamaran.dilamarPada });
      return baru!;
    });
  }

  async hapus(penggunaId: string, lowonganId: string) {
    await this.db.delete(lamaran).where(milik(penggunaId, lowonganId));
  }
}
