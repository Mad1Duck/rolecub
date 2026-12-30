import { createHash } from "node:crypto";

/** Kode lowongan dari link-nya. Harus sama dengan `kode` di apps/desktop/src/db.ts. */
export const kode = (link: string) => createHash("sha256").update(link).digest("hex").slice(0, 24);
export const sidik = (isi: string) => createHash("md5").update(isi).digest("hex");
