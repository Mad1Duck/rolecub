import type { Email, EmailTerlacak, JenisEmail } from "@rolecub/core";
import { ExternalLink } from "lucide-react";
import { waktu } from "@/components";

const NAMA_JENIS: Record<JenisEmail, string> = { konfirmasi: "Lamaran diterima sistem", interview: "Undangan interview", diterima: "Tawaran kerja", ditolak: "Ditolak", lain: "" };
const namaSaja = (dari: string) => dari.replace(/\s*<.*>$/, "").replace(/^"|"$/g, "") || dari;

/** Daftar email; isinya terbuka di tempat saat diklik. */
export function DaftarEmail({ email }: { email: (Email | EmailTerlacak)[] }) {
  return (
    <ul className="divide-y">
      {email.map((e) => (
        <li key={e.id}>
          <details className="group">
            <summary className="cursor-pointer list-none rounded-lg p-2.5 hover:bg-surface">
              <span className="flex justify-between gap-3 text-[13px] text-muted">
                <span className="min-w-0 truncate">{e.masuk ? namaSaja(e.dari) : "Kamu"}</span>
                <span className="shrink-0">{waktu(e.waktu)}</span>
              </span>
              <span className="mt-0.5 block truncate text-[15px] font-semibold group-open:whitespace-normal">{e.perihal || "(tanpa perihal)"}</span>
              {"judul" in e && <span className="mt-0.5 block truncate text-[13px] text-accent">{e.judul} · <span className="inline-block first-letter:uppercase">{e.perusahaan}</span></span>}
              {NAMA_JENIS[e.jenis] && <span className="mt-0.5 block text-[13px] font-semibold">{NAMA_JENIS[e.jenis]}</span>}
              <span className="mt-0.5 line-clamp-2 text-muted group-open:hidden">{e.cuplikan}</span>
            </summary>
            <div className="px-2.5 pt-1 pb-4">
              <p className="text-[13px] break-words text-muted">Dari {e.dari}</p>
              <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">{e.isi || "Email ini tidak berisi teks."}</p>
              {e.terpotong && <p className="mt-3 text-[13px] text-muted">Emailnya panjang, jadi sisanya hanya ada di Gmail.</p>}
              <a href={e.link} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-accent">
                Buka di Gmail <ExternalLink className="size-4" />
              </a>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
