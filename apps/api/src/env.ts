import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const benar = (bawaan: string) => z.string().default(bawaan).transform((v) => v === "true");

export const env = z
  .object({
    NODE_ENV: z.string().default("development"),
    /** Docker memakai 0.0.0.0. */
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().default(3110),
    DATABASE_URL: z.string().default("postgresql://app:app@localhost:5436/rolecub"),
    REDIS_URL: z.string().default("redis://localhost:6386"),
    /** Kosong = tidak ada login Google; saat development diganti login uji. */
    GOOGLE_CLIENT_ID: z.string().trim().default(""),
    GOOGLE_CLIENT_SECRET: z.string().trim().default(""),
    /** Email Google yang boleh mengatur sumber lowongan, dipisah koma. */
    ADMIN_EMAIL: z.string().default("").transform((v) => v.toLowerCase().split(",").map((x) => x.trim()).filter(Boolean)),
    /** Folder program Python. */
    RADAR_DIR: z.string().default(path.join(import.meta.dir, "../../radar")),
    PYTHON: z.string().default(process.platform === "win32" ? "python" : "python3"),
    /** Nama antrean BullMQ. Tes memakai nama lain. */
    RADAR_ANTREAN: z.string().default("radar"),
    /** Hanya dibaca pekerja: false = tanpa jadwal harian. */
    RADAR_OTOMATIS: benar("true"),
    /** Pola cron dalam WIB. */
    RADAR_JADWAL: z.string().default("0 6 * * *"),
    LOG_REQUESTS: benar("true"),
  })
  .parse(process.env);
