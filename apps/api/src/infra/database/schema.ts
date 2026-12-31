import { type Sistem, TAHAP } from "@rolecub/core";
import type { Kriteria } from "@rolecub/core/kriteria";
import { date, index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const dibuat = timestamp("dibuat", { withTimezone: true }).notNull().defaultNow();

/** CV, API key, penilaian, dan draf tidak ada di sini: semuanya tetap di laptop pengguna. */
export const pengguna = pgTable("pengguna", {
  id: uuid("id").primaryKey().defaultRandom(),
  nama: text("nama").notNull(),
  /** Id tetap akun Google ("sub"). */
  googleSub: text("google_sub").notNull().unique(),
  /** Hanya disimpan kalau ada di ADMIN_EMAIL saat masuk; email pengguna lain tidak disimpan. */
  email: text("email"),
  /** Kosong = belum diisi. */
  kriteria: jsonb("kriteria").$type<Kriteria>(),
  dibuat,
});

/** Token hanya disimpan sidik jarinya. */
export const sesi = pgTable(
  "sesi",
  {
    tokenHash: text("token_hash").primaryKey(),
    penggunaId: uuid("pengguna_id").notNull().references(() => pengguna.id, { onDelete: "cascade" }),
    /** Diperpanjang selama dipakai. */
    dipakai: timestamp("dipakai", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sesi_pengguna_index").on(table.penggunaId)],
);

/** Kode sekali pakai yang ditukar aplikasi desktop menjadi sesi. */
export const kodeMasuk = pgTable("kode_masuk", {
  kodeHash: text("kode_hash").primaryKey(),
  penggunaId: uuid("pengguna_id").notNull().references(() => pengguna.id, { onDelete: "cascade" }),
  /** sha256 dari rahasia yang hanya dipegang aplikasi yang meminta masuk. */
  tantangan: text("tantangan").notNull(),
  dibuat,
});

/** Semua lowongan remote, dipakai bersama. Yang cocok untuk tiap pengguna dihitung saat diminta. */
export const lowongan = pgTable(
  "lowongan",
  {
    /** Dari link-nya (shared/kode.ts), sama dengan kode di aplikasi desktop. */
    id: text("id").primaryKey(),
    link: text("link").notNull(),
    /** greenhouse, lever, lever-eu, ashby, workable, recruitee */
    sistem: text("sistem").notNull(),
    perusahaan: text("perusahaan").notNull(),
    judul: text("judul").notNull(),
    lokasi: text("lokasi").notNull(),
    /** Kosong = tidak disebut. */
    bentuk: text("bentuk"),
    posting: date("posting").notNull(),
    tenggat: date("tenggat"),
    isi: text("isi").notNull().default(""),
    /** md5 dari `isi`. */
    sidik: text("sidik").notNull(),
    pertama: date("pertama").notNull(),
    terakhir: date("terakhir").notNull(),
  },
  (table) => [index("lowongan_terakhir_index").on(table.terakhir)],
);

export const lamaran = pgTable(
  "lamaran",
  {
    penggunaId: uuid("pengguna_id").notNull().references(() => pengguna.id, { onDelete: "cascade" }),
    lowonganId: text("lowongan_id").notNull().references(() => lowongan.id),
    tahap: text("tahap", { enum: TAHAP }).notNull(),
    catatan: text("catatan").notNull().default(""),
    dilamarPada: date("dilamar_pada"),
    diubah: timestamp("diubah", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.penggunaId, table.lowonganId] }), index("lamaran_lowongan_index").on(table.lowonganId)],
);

/** Perusahaan yang ditambahkan pengelola; selalu diambil, di luar sampel acak. */
export const sumber = pgTable("sumber", { sistem: text("sistem").$type<Sistem>().notNull(), papan: text("papan").notNull(), dibuat }, (table) => [primaryKey({ columns: [table.sistem, table.papan] })]);

/** Satu baris per pengambilan yang selesai. */
export const impor = pgTable("impor", { id: uuid("id").primaryKey().defaultRandom(), hari: date("hari").notNull(), dibuat });
