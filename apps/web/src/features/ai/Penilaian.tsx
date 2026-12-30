import type { Kecocokan, Lowongan, StatusAi } from "@rolecub/core";
import { api, Button, cn } from "@rolecub/ui";
import { attempt } from "@/useLoad";

const warna = (skor: number) => (skor >= 80 ? "text-ok" : skor >= 50 ? "text-warn" : "text-muted");

export const Skor = ({ nilai }: { nilai: Kecocokan }) => (
  <span className={cn("font-semibold tabular-nums", nilai.usang ? "text-muted" : warna(nilai.skor))} title={nilai.usang ? "Dinilai dengan CV lama" : undefined}>
    CV {nilai.skor}%{nilai.usang && " (CV lama)"}
  </span>
);

export const mintaNilai = (id: string[], onUbah: (ai: StatusAi) => void) => attempt(async () => onUbah(await api<StatusAi>("/ai/nilai", { lowongan: id })));

/** Ajakan di atas daftar: unggah CV, nilai yang belum dinilai, atau kemajuannya. */
export function BarisNilai({ ai, data, onUbah, onCv }: { ai: StatusAi; data: Lowongan[]; onUbah: (ai: StatusAi) => void; onCv: () => void }) {
  const belum = data.filter((b) => !b.kecocokan || b.kecocokan.usang).map((b) => b.id);
  const gagal = ai.gagal.filter((g) => g.jenis === "nilai");
  if (ai.menilai.length && ai.membaca) return <Baris teks="Claude sedang membaca CV" />;
  if (ai.menilai.length) return <Baris teks={`Menilai kecocokan, sisa ${ai.menilai.length}`} />;
  if (!ai.cv || !ai.siap) return <Baris teks="Urutkan lowongan menurut CV" tombol={ai.cv ? "Pasang AI" : "Unggah CV"} onKlik={onCv} />;
  if (!belum.length) return null;
  return <Baris teks={gagal.length ? `${gagal.length} gagal dinilai. ${gagal[0]!.pesan}` : `${belum.length} belum dinilai`} galat={gagal.length > 0} tombol={gagal.length ? "Coba lagi" : "Nilai"} onKlik={() => void mintaNilai(belum.slice(0, 500), onUbah)} />;
}

const Baris = ({ teks, tombol, galat, onKlik }: { teks: string; tombol?: string; galat?: boolean; onKlik?: () => void }) => (
  <div className="mx-2 mt-3 flex min-h-13 items-center justify-between gap-3 rounded-xl bg-surface py-2 pr-2 pl-4 lg:mt-4 lg:mr-3 lg:ml-0">
    <p role="status" className={galat ? "text-danger" : "text-muted"}>{teks}</p>
    {tombol && <Button variant="outline" onClick={onKlik}>{tombol}</Button>}
  </div>
);

const Daftar = ({ judul, isi }: { judul: string; isi: string[] }) =>
  isi.length > 0 && (
    <div className="min-w-0 flex-1 basis-56">
      <h4 className="text-[13px] font-semibold text-muted">{judul}</h4>
      <ul className="mt-1.5 list-disc space-y-1 pl-4.5 text-[15px] leading-normal marker:text-muted">
        {isi.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </div>
  );

export const RincianNilai = ({ nilai }: { nilai: Kecocokan }) => (
  <section aria-label="Kecocokan dengan CV" className="flex flex-col gap-4">
    <p className="text-[15px] leading-normal">
      <Skor nilai={nilai} /> <span className="ml-1">{nilai.ringkas}</span>
    </p>
    <div className="flex flex-wrap gap-x-8 gap-y-4">
      <Daftar judul="Sesuai dengan CV" isi={nilai.kuat} />
      <Daftar judul="Belum terlihat di CV" isi={nilai.kurang} />
    </div>
  </section>
);
