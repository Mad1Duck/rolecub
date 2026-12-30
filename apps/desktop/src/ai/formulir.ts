import type { Pertanyaan } from "@rolecub/core";
import { z } from "zod";

const kolom = z.object({
  label: z.string(),
  required: z.boolean().nullish(),
  fields: z.array(z.object({ name: z.string(), type: z.string(), values: z.array(z.object({ label: z.coerce.string() })).nullish() })),
});
const jawabanGreenhouse = z.object({ questions: z.array(kolom).nullish(), location_questions: z.array(kolom).nullish() });

/** CV diunggah sendiri dan surat lamaran punya tempat sendiri di draf. */
const DILEWATI = new Set(["resume", "resume_text", "cover_letter", "cover_letter_text"]);

/** Pertanyaan yang bisa dijawab. Data diri sensitif (ras, disabilitas, status veteran) ada di bagian lain dan sengaja tidak dibaca. */
export function uraikan(data: unknown): Pertanyaan[] {
  const { questions, location_questions } = jawabanGreenhouse.parse(data);
  return [...(questions ?? []), ...(location_questions ?? [])].flatMap(({ label, required, fields }) => {
    const isian = fields.find((f) => !DILEWATI.has(f.name) && f.type !== "input_file" && f.type !== "input_hidden");
    if (!isian || fields.some((f) => DILEWATI.has(f.name))) return [];
    return [{ label: label.trim(), wajib: !!required, pilihan: isian.values?.map((v) => v.label) ?? [], banyak: isian.type === "multi_value_multi_select", kolom: isian.name }];
  });
}

export type Alamat = { sistem: string; papan: string; link: string };

export function nomorGreenhouse({ sistem, link }: Alamat): string | null {
  if (sistem !== "greenhouse") return null;
  const alamat = new URL(link);
  const nomor = alamat.searchParams.get("gh_jid") ?? alamat.pathname.match(/\/jobs\/(\d+)/)?.[1] ?? "";
  return /^\d+$/.test(nomor) ? nomor : null;
}

/** Pertanyaan formulir dari API publik Greenhouse; null = tidak bisa dibaca (sistem lain, atau lowongannya sudah ditutup). */
export async function bacaFormulir(lowongan: Alamat): Promise<Pertanyaan[] | null> {
  const nomor = nomorGreenhouse(lowongan);
  if (!nomor) return null;
  try {
    const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(lowongan.papan)}/jobs/${nomor}?questions=true`, { signal: AbortSignal.timeout(20_000) });
    return res.ok ? uraikan(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Halaman formulirnya sendiri. Formulir Greenhouse selalu bisa dibuka langsung, juga kalau perusahaannya memakai situs sendiri. */
export function alamatFormulir(lowongan: Alamat): string {
  const nomor = nomorGreenhouse(lowongan);
  if (nomor) return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(lowongan.papan)}&token=${nomor}`;
  const link = lowongan.link.replace(/[?#].*$/, "").replace(/\/$/, "");
  if (lowongan.sistem.startsWith("lever")) return `${link}/apply`;
  if (lowongan.sistem === "ashby") return `${link}/application`;
  if (lowongan.sistem === "workable") return `${link}/apply`;
  if (lowongan.sistem === "recruitee") return `${link}/c/new`;
  return lowongan.link;
}
