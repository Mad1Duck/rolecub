import "dotenv/config";
import path from "node:path";
import { z } from "zod";

export const env = z
  .object({
    NODE_ENV: z.string().default("development"),
    /** Tidak ada login, jadi bawaannya hanya bisa dibuka dari laptop ini. Docker memakai 0.0.0.0. */
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().default(3110),
    DATABASE_URL: z.string().default("postgresql://app:app@localhost:5436/loker"),
    /** Folder program Python. */
    RADAR_DIR: z.string().default(path.join(import.meta.dir, "../../radar")),
    PYTHON: z.string().default(process.platform === "win32" ? "python" : "python3"),
    REDIS_URL: z.string().default("redis://localhost:6386"),
    /** Nama antrean BullMQ. Tes memakai nama lain. */
    RADAR_ANTREAN: z.string().default("radar"),
    /** Hanya dibaca pekerja: false = tanpa jadwal harian. */
    RADAR_OTOMATIS: z.string().default("true").transform((v) => v === "true"),
    /** Pola cron dalam WIB. */
    RADAR_JADWAL: z.string().default("0 6 * * *"),
    /** Kosong = fitur AI mati. */
    ANTHROPIC_API_KEY: z.string().trim().default(""),
    AI_MODEL: z.string().default("claude-opus-5-6"),
    /** Memisahkan CV dan antrean AI. Tes memakai ruang lain. */
    AI_RUANG: z.string().default("utama"),
    LOG_REQUESTS: z.string().default("true").transform((v) => v === "true"),
  })
  .parse(process.env);
