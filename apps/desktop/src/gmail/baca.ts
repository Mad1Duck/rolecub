/** Membaca satu pesan Gmail dan mengenali jenisnya di laptop ini, tanpa AI. */
import type { JenisEmail } from "@rolecub/core";
import { polos, rapat } from "../radar/seragam";

export type Bagian = { mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { data?: string }; parts?: Bagian[] };
export type Pesan = { id: string; threadId: string; labelIds?: string[]; internalDate: string; payload: Bagian };
export type Surat = { id: string; utas: string; waktu: string; masuk: boolean; dari: string; balas: string; perihal: string; isi: string; jenis: JenisEmail };

export const ISI_MAKS = 8000;

function cariBagian(b: Bagian, jenis: string): string {
  if (b.mimeType === jenis && !b.filename && b.body?.data) return Buffer.from(b.body.data, "base64url").toString("utf-8");
  for (const anak of b.parts ?? []) {
    const isi = cariBagian(anak, jenis);
    if (isi) return isi;
  }
  return "";
}

/** Kutipan email sebelumnya dibuang, supaya isi lama tidak dikira kabar baru. */
const tanpaKutipan = (teks: string) => teks.split(/^(?:On .{5,200}wrote:|Pada .{5,200}menulis:|-{2,} ?(?:Original Message|Forwarded message).*)\s*$/ms)[0]!.replace(/^>.*$/gm, "");

export function uraikanPesan(p: Pesan): Surat {
  const kepala = (nama: string) => p.payload.headers?.find((h) => h.name.toLowerCase() === nama)?.value.trim() ?? "";
  const html = cariBagian(p.payload, "text/html").split(/<(?:div|blockquote)[^>]*class="?gmail_quote/i)[0]!;
  const isi = rapat(tanpaKutipan(cariBagian(p.payload, "text/plain") || polos(html))).slice(0, ISI_MAKS);
  const perihal = kepala("subject").slice(0, 300);
  const masuk = !p.labelIds?.includes("SENT");
  return { id: p.id, utas: p.threadId, waktu: new Date(Number(p.internalDate)).toISOString(), masuk, dari: kepala("from").slice(0, 200), balas: (kepala("reply-to") || kepala("from")).slice(0, 200), perihal, isi, jenis: masuk ? jenisEmail(perihal, isi) : "lain" };
}

/** "Kalau kamu cocok, kami hubungi untuk interview" adalah janji, bukan undangan. */
const BERSYARAT = /\b(if|should|jika|apabila|bila|kalau)\b[^]{0,90}\b(selected|match(es)?|fit|shortlisted|qualif\w+|mov(e|ing) forward|suitable|successful|aligns?|we('re| are) interested|cocok|lolos|sesuai|terpilih)\b/i;
const DITOLAK = new RegExp(
  [
    "(\\bnot|n't|\\bunable) (to )?(be able to |be )?(mov(e|ing)|proceed(ing)?|progress(ing)?|advanc(e|ing)|continu(e|ing))\\b(?! until)",
    "\\b(decided|chosen|opted|going|elected) (not )?to (pursue|proceed with|move forward with|go with|advance) (other|another|different|candidates)",
    "\\bmov(e|ed|ing) forward with (other|another|different|candidates)",
    "\\bregret to inform\\b",
    "(\\bnot|n't) (been )?(selected|successful|shortlisted)\\b",
    "\\b(position|role) has (already |now )?been (filled|closed)",
    "\\b(tidak|belum) (dapat|bisa) (kami )?(melanjutkan|memproses|menerima|lanjut)",
    "\\btidak (lolos|terpilih)\\b",
  ].join("|"),
  "i",
);
const DITERIMA = /\b(pleased|happy|excited|delighted|thrilled) to (offer you|extend)\b(?! (an? |the )?(interview|opportunity))|\b(offer letter|job offer|surat penawaran)\b/i;
const INTERVIEW = new RegExp(
  [
    "\\b(schedule|book|set up|arrange|pick|choose|select|find|invit\\w+)\\b[^]{0,80}\\b(interview|call|chat|conversation|time ?slot)\\b",
    "\\binterview (invitation|invite|request|confirmation|confirmed|scheduled)\\b",
    "\\b(like|love) to (invite|speak|chat|meet|talk)\\b",
    "\\bcalendly\\.com/",
    "\\b(mengundang|undangan|jadwal\\w*|menjadwalkan)\\b[^]{0,60}\\b(wawancara|interview)\\b",
  ].join("|"),
  "i",
);
const KONFIRMASI = /\bthank(s| you)\b[^]{0,30}\b(applying|application|interest|submitting)\b|\b(received|got) your application\b|\bapplication (has been |was )?(received|submitted|sent)\b|\bterima kasih\b[^]{0,40}\b(melamar|lamaran)\b|\blamaran\b[^]{0,40}\bkami terima\b/i;

/** Dinilai per kalimat; yang mengubah tahap tetap harus disetujui pengguna. */
export function jenisEmail(perihal: string, isi: string): JenisEmail {
  const kalimat = [perihal, ...isi.replace(/([^\n])\n(?!\n|•)/g, "$1 ").replace(/[’‘]/g, "'").split(/(?<=[.!?])\s+|\n+/)].filter((k) => !BERSYARAT.test(k));
  const ada = (pola: RegExp) => kalimat.some((k) => pola.test(k));
  return ada(DITOLAK) ? "ditolak" : ada(DITERIMA) ? "diterima" : ada(INTERVIEW) ? "interview" : ada(KONFIRMASI) ? "konfirmasi" : "lain";
}

const TANPA_BALAS = /no[-_.]?reply|do[-_.]?not[-_.]?reply|notifications?@|mailer-daemon/i;
/** Alamat orang yang bisa dibalas, atau null untuk pengirim otomatis. */
export function alamatBalas(teks: string): string | null {
  const alamat = teks.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] ?? teks.match(/^[^\s<>]+@[^\s<>]+$/)?.[0];
  return alamat && !TANPA_BALAS.test(alamat) ? alamat : null;
}
