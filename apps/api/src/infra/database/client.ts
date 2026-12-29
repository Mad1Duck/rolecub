import { drizzle } from "drizzle-orm/node-postgres";
import { container, Injectable, type OnDestroy, Singleton, useTransaction } from "hono-forge";
import { DB, type Db, type Tx } from "@app/config/tokens";
import { env } from "@app/env";

export const db = drizzle({ connection: { connectionString: env.DATABASE_URL, max: 10 } });

container.registerInstance(DB, db);

/** Transaksi yang sedang berjalan (dari @Transaction), atau koneksi biasa. */
export const active = (fallback: Db) => (useTransaction<Tx>() ?? fallback) as Db;

@Injectable([DB])
@Singleton()
export class DatabaseLifecycle implements OnDestroy {
  constructor(private db: Db) {}

  async onDestroy() {
    await this.db.$client.end();
  }
}
