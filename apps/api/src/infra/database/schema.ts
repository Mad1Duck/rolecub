import { type Jawaban, STATUS, TAHAP } from "@loker/core";
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Lowongan yang pernah lolos saringan. Tidak dihapus saat impor, supaya lamarannya tetap punya rujukan. */
export const lowongan = pgTable("lowongan", {
  id: uuid("id").primaryKey().defaultRandom(),
  link: text("link").notNull().unique(),
  /** greenhouse, lever, lever-eu, ashby; "contoh" = data dari cli/seed.ts. */
  sistem: text("sistem").notNull(),
  perusahaan: text("perusahaan").notNull(),
  judul: text("judul").notNull(),
  lokasi: text("lokasi").notNull(),
  /** Kosong = tidak disebut. */
  bentuk: text("bentuk"),
  posting: date("posting").notNull(),
  tenggat: date("tenggat"),
  isi: text("isi").notNull().default(""),
  pertama: date("pertama").notNull(),
  terakhir: date("terakhir").notNull(),
});

/** Hasil saringan radar.py yang terakhir diimpor; diganti seluruhnya tiap impor. */
export const hasil = pgTable(
  "hasil",
  {
    lowonganId: uuid("lowongan_id").notNull().references(() => lowongan.id, { onDelete: "cascade" }),
    pencarian: text("pencarian").notNull(),
    status: text("status", { enum: STATUS }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.lowonganId, table.pencarian] }), index("hasil_pencarian_index").on(table.pencarian, table.status)],
);

/** Isian pengguna sendiri; impor tidak pernah menyentuhnya. */
export const lamaran = pgTable("lamaran", {
  lowonganId: uuid("lowongan_id").primaryKey().references(() => lowongan.id),
  tahap: text("tahap", { enum: TAHAP }).notNull(),
  catatan: text("catatan").notNull().default(""),
  dilamarPada: date("dilamar_pada"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** CV pengguna. Hanya satu baris; tes memakai ruang lain (AI_RUANG). */
export const cv = pgTable("cv", {
  ruang: text("ruang").primaryKey(),
  nama: text("nama").notNull(),
  /** PDF dalam base64, bentuk yang diminta Claude. */
  berkas: text("berkas").notNull(),
  /** Sidik jari berkasnya, untuk mengenali penilaian dari CV lama. */
  versi: text("versi").notNull(),
  /** Hal yang tidak ada di CV tetapi sering ditanyakan, misalnya kapan bisa mulai. */
  fakta: text("fakta").notNull().default(""),
  diunggah: timestamp("diunggah", { withTimezone: true }).notNull().defaultNow(),
});

export const kecocokan = pgTable("kecocokan", {
  lowonganId: uuid("lowongan_id").primaryKey().references(() => lowongan.id, { onDelete: "cascade" }),
  versi: text("versi").notNull(),
  skor: integer("skor").notNull(),
  ringkas: text("ringkas").notNull(),
  kuat: jsonb("kuat").$type<string[]>().notNull(),
  kurang: jsonb("kurang").$type<string[]>().notNull(),
});

/** Bahan lamaran buatan Claude yang bisa diubah pengguna. */
export const draf = pgTable("draf", {
  lowonganId: uuid("lowongan_id").primaryKey().references(() => lowongan.id, { onDelete: "cascade" }),
  versi: text("versi").notNull(),
  surat: text("surat").notNull(),
  jawaban: jsonb("jawaban").$type<Jawaban[]>().notNull(),
  formulir: boolean("formulir").notNull(),
});

/** Satu baris per impor, supaya tanggalnya ada walau hasilnya nol. */
export const impor = pgTable("impor", {
  id: uuid("id").primaryKey().defaultRandom(),
  hari: date("hari").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
