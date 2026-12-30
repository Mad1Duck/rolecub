CREATE TABLE "impor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hari" date NOT NULL,
	"dibuat" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kode_masuk" (
	"kode_hash" text PRIMARY KEY NOT NULL,
	"pengguna_id" uuid NOT NULL,
	"tantangan" text NOT NULL,
	"dibuat" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lamaran" (
	"pengguna_id" uuid NOT NULL,
	"lowongan_id" text NOT NULL,
	"tahap" text NOT NULL,
	"catatan" text DEFAULT '' NOT NULL,
	"dilamar_pada" date,
	"diubah" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lamaran_pengguna_id_lowongan_id_pk" PRIMARY KEY("pengguna_id","lowongan_id")
);
--> statement-breakpoint
CREATE TABLE "lowongan" (
	"id" text PRIMARY KEY NOT NULL,
	"link" text NOT NULL,
	"sistem" text NOT NULL,
	"perusahaan" text NOT NULL,
	"judul" text NOT NULL,
	"lokasi" text NOT NULL,
	"bentuk" text,
	"posting" date NOT NULL,
	"tenggat" date,
	"isi" text DEFAULT '' NOT NULL,
	"sidik" text NOT NULL,
	"pertama" date NOT NULL,
	"terakhir" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pengguna" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nama" text NOT NULL,
	"google_sub" text NOT NULL,
	"kriteria" jsonb,
	"dibuat" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengguna_google_sub_unique" UNIQUE("google_sub")
);
--> statement-breakpoint
CREATE TABLE "sesi" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"pengguna_id" uuid NOT NULL,
	"dipakai" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kode_masuk" ADD CONSTRAINT "kode_masuk_pengguna_id_pengguna_id_fk" FOREIGN KEY ("pengguna_id") REFERENCES "public"."pengguna"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lamaran" ADD CONSTRAINT "lamaran_pengguna_id_pengguna_id_fk" FOREIGN KEY ("pengguna_id") REFERENCES "public"."pengguna"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lamaran" ADD CONSTRAINT "lamaran_lowongan_id_lowongan_id_fk" FOREIGN KEY ("lowongan_id") REFERENCES "public"."lowongan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesi" ADD CONSTRAINT "sesi_pengguna_id_pengguna_id_fk" FOREIGN KEY ("pengguna_id") REFERENCES "public"."pengguna"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lamaran_lowongan_index" ON "lamaran" USING btree ("lowongan_id");--> statement-breakpoint
CREATE INDEX "lowongan_terakhir_index" ON "lowongan" USING btree ("terakhir");--> statement-breakpoint
CREATE INDEX "sesi_pengguna_index" ON "sesi" USING btree ("pengguna_id");