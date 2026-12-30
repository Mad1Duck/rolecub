import type { Kriteria } from "@rolecub/core/kriteria";
import { eq } from "drizzle-orm";
import { Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { pengguna } from "@app/infra/database/schema";

@Injectable([DB])
@Singleton()
export class KriteriaService {
  constructor(private db: Db) {}

  async baca(id: string) {
    const [baris] = await this.db.select({ kriteria: pengguna.kriteria }).from(pengguna).where(eq(pengguna.id, id));
    return baris?.kriteria ?? null;
  }

  async simpan(id: string, kriteria: Kriteria) {
    await this.db.update(pengguna).set({ kriteria }).where(eq(pengguna.id, id));
  }
}
