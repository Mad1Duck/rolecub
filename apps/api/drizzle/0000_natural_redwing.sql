CREATE TABLE "hasil" (
	"lowongan_id" uuid NOT NULL,
	"pencarian" text NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "hasil_lowongan_id_pencarian_pk" PRIMARY KEY("lowongan_id","pencarian")
);
--> statement-breakpoint
CREATE TABLE "impor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hari" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lamaran" (
	"lowongan_id" uuid PRIMARY KEY NOT NULL,
	"tahap" text NOT NULL,
	"catatan" text DEFAULT '' NOT NULL,
	"dilamar_pada" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lowongan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"link" text NOT NULL,
	"sistem" text NOT NULL,
	"perusahaan" text NOT NULL,
	"judul" text NOT NULL,
	"lokasi" text NOT NULL,
	"bentuk" text,
	"posting" date NOT NULL,
	"tenggat" date,
	"isi" text DEFAULT '' NOT NULL,
	"pertama" date NOT NULL,
	"terakhir" date NOT NULL,
	CONSTRAINT "lowongan_link_unique" UNIQUE("link")
);
--> statement-breakpoint
ALTER TABLE "hasil" ADD CONSTRAINT "hasil_lowongan_id_lowongan_id_fk" FOREIGN KEY ("lowongan_id") REFERENCES "public"."lowongan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lamaran" ADD CONSTRAINT "lamaran_lowongan_id_lowongan_id_fk" FOREIGN KEY ("lowongan_id") REFERENCES "public"."lowongan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hasil_pencarian_index" ON "hasil" USING btree ("pencarian","status");