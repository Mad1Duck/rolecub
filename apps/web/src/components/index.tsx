import { type Lowongan, NAMA_STATUS, NAMA_TAHAP, umurHari } from "@rolecub/core";
import { Button, cn } from "@rolecub/ui";

const lencana = "inline-block rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

export function Status({ baris }: { baris: Lowongan }) {
  const status = baris.hasil.some((h) => h.status === "cocok") ? "cocok" : baris.hasil.length ? "cek" : null;
  return <span className={cn(lencana, status === "cocok" ? "bg-ok-soft text-ok" : status === "cek" ? "bg-warn-soft text-warn" : "bg-surface text-muted")}>{status ? NAMA_STATUS[status] : "Tidak di hasil terakhir"}</span>;
}

export const Tahap = ({ baris }: { baris: Lowongan }) => baris.lamaran && <span className={cn(lencana, "bg-accent text-white")}>{NAMA_TAHAP[baris.lamaran.tahap]}</span>;

export const Gagal = ({ pesan, onRetry }: { pesan: string; onRetry: () => void }) => (
  <div className="flex flex-col items-start gap-3 p-6">
    <p role="alert">{pesan}</p>
    <Button variant="outline" onClick={onRetry}>
      Coba lagi
    </Button>
  </div>
);

export const Galat = ({ pesan }: { pesan: string }) => pesan && <p role="alert" className="text-danger">{pesan}</p>;

export const tanggal = (hari: string) => new Date(`${hari}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

export const umur = (posting: string) => (umurHari(posting) === 0 ? "hari ini" : `${umurHari(posting)} hari lalu`);
