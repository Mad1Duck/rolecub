CREATE TABLE "cv" (
	"ruang" text PRIMARY KEY NOT NULL,
	"nama" text NOT NULL,
	"berkas" text NOT NULL,
	"versi" text NOT NULL,
	"fakta" text DEFAULT '' NOT NULL,
	"diunggah" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "draf" (
	"lowongan_id" uuid PRIMARY KEY NOT NULL,
	"versi" text NOT NULL,
	"surat" text NOT NULL,
	"jawaban" jsonb NOT NULL,
	"formulir" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kecocokan" (
	"lowongan_id" uuid PRIMARY KEY NOT NULL,
	"versi" text NOT NULL,
	"skor" integer NOT NULL,
	"ringkas" text NOT NULL,
	"kuat" jsonb NOT NULL,
	"kurang" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draf" ADD CONSTRAINT "draf_lowongan_id_lowongan_id_fk" FOREIGN KEY ("lowongan_id") REFERENCES "public"."lowongan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kecocokan" ADD CONSTRAINT "kecocokan_lowongan_id_lowongan_id_fk" FOREIGN KEY ("lowongan_id") REFERENCES "public"."lowongan"("id") ON DELETE cascade ON UPDATE no action;