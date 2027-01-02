import { type Lowongan, namaSistem, terkirim } from "@rolecub/core";
import { cn } from "@rolecub/ui";
import { Star, Undo2, X } from "lucide-react";
import { Baru, Status, Tahap, Tindakan, umur } from "@/components";
import { Skor } from "../ai/Penilaian";
import type { Simpan } from "./useLowongan";

const tombol = "flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-accent";

type Masukan = { onBuka: (id: string) => void; simpan: Simpan; onSisihkan: (baris: Lowongan) => void; baru: (baris: Lowongan) => boolean };

function Baris({ baris, dipilih, onBuka, simpan, onSisihkan, baru }: Masukan & { baris: Lowongan; dipilih: boolean }) {
  const { lamaran } = baris;
  const lanjut = terkirim(lamaran?.tahap);
  const disisihkan = lamaran?.tahap === "dilewati";
  return (
    <li className={cn("flex items-start rounded-xl", dipilih ? "bg-accent-soft" : "hover:bg-surface")}>
      <a
        href={`#${baris.id}`}
        aria-current={dipilih || undefined}
        className="min-w-0 flex-1 rounded-xl py-3.5 pl-4 -outline-offset-2!"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          onBuka(baris.id);
        }}>
        <span className="block text-[15px] leading-snug font-semibold">{baris.judul}</span>
        <span className="mt-1 block truncate first-letter:uppercase">
          {baris.perusahaan}
        </span>
        <span className="block truncate text-muted">{baris.lokasi || "Lokasi tidak disebut"}
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
          {baru(baris) && <Baru />}
          <Status baris={baris} />
          {baris.kecocokan && <Skor nilai={baris.kecocokan} />}
          {umur(baris.posting)}
          <span>{namaSistem(baris.sistem)}</span>
          {lanjut && <Tahap baris={baris} />}
          <Tindakan baris={baris} />
        </span>
      </a>
      {lanjut ? (
        <span className="w-4" />
      ) : (
        <div className="mt-1 mr-1 flex shrink-0 flex-col">
          {!disisihkan && (
            <button
              type="button"
              aria-pressed={!!lamaran}
              aria-label={`Simpan ${baris.judul}, ${baris.perusahaan}`}
              title={lamaran ? "Batal simpan" : "Simpan"}
              className={tombol}
              onClick={() => {
                if (!lamaran) void simpan(baris.id, { tahap: "disimpan", catatan: "" });
                else if (!lamaran.catatan || confirm("Batal simpan? Catatannya ikut terhapus.")) void simpan(baris.id, null);
              }}>
              <Star className={cn("size-4.5", lamaran && "fill-accent text-accent")} />
            </button>
          )}
          <button type="button" className={tombol} title={disisihkan ? "Kembalikan" : "Tidak tertarik"} aria-label={`${disisihkan ? "Kembalikan" : "Tidak tertarik"}: ${baris.judul}, ${baris.perusahaan}`} onClick={() => onSisihkan(baris)}>
            {disisihkan ? <Undo2 className="size-4.5" /> : <X className="size-4.5" />}
          </button>
        </div>
      )}
    </li>
  );
}

export const Daftar = ({ data, dipilih, ...sisa }: Masukan & { data: Lowongan[]; dipilih?: string }) => (
  <ul className="flex flex-col gap-1 p-2 lg:py-4 lg:pr-3 lg:pl-0">
    {data.map((b) => (
      <Baris key={b.id} baris={b} dipilih={b.id === dipilih} {...sisa} />
    ))}
  </ul>
);
