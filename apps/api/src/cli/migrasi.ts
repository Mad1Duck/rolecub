/** Menjalankan migrasi. Riwayatnya sama dengan `drizzle-kit migrate`, tetapi penyebab kegagalannya ditulis. */
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { env } from "@app/env";

const db = drizzle({ connection: { connectionString: env.DATABASE_URL, max: 1, connectionTimeoutMillis: 10_000 } });
const kode = await migrate(db, { migrationsFolder: path.join(import.meta.dir, "../../drizzle") }).then(
  () => (console.log("Migrasi selesai."), 0),
  (galat: Error) => {
    // galat drizzle membungkus galat Postgres, yang memuat alasan sebenarnya
    const asal = (galat.cause ?? galat) as Error & { code?: string };
    console.error(`Migrasi gagal: ${asal.message || "tidak bisa tersambung"}${asal.code ? ` (${asal.code})` : ""}`);
    return 1;
  },
);
await db.$client.end();
process.exit(kode);
