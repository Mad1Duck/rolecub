CREATE TABLE "sumber" (
	"sistem" text NOT NULL,
	"papan" text NOT NULL,
	"dibuat" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sumber_sistem_papan_pk" PRIMARY KEY("sistem","papan")
);
--> statement-breakpoint
ALTER TABLE "pengguna" ADD COLUMN "email" text;