import type { Pertanyaan } from "@loker/core";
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
    return [{ label: label.trim(), wajib: !!required, pilihan: isian.values?.map((v) => v.label) ?? [], banyak: isian.type === "multi_value_multi_select" }];
  });
}

/** Pertanyaan formulir dari API publik Greenhouse; null = tidak bisa dibaca (sistem lain, atau lowongannya sudah ditutup). */
export async function bacaFormulir({ sistem, perusahaan, link }: { sistem: string; perusahaan: string; link: string }): Promise<Pertanyaan[] | null> {
  if (sistem !== "greenhouse") return null;
  const alamat = new URL(link);
  const nomor = alamat.searchParams.get("gh_jid") ?? alamat.pathname.match(/\/jobs\/(\d+)/)?.[1];
  if (!nomor || !/^\d+$/.test(nomor)) return null;
  try {
    const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(perusahaan)}/jobs/${nomor}?questions=true`, { signal: AbortSignal.timeout(20_000) });
    return res.ok ? uraikan(await res.json()) : null;
  } catch {
    return null;
  }
}
