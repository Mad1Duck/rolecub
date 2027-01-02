import { hariTanpaKabar, type Lowongan, NAMA_STATUS, NAMA_TAHAP, SALDO_HABIS, umurHari, usulanTahap } from "@rolecub/core";
import { Button, cn } from "@rolecub/ui";
import { ExternalLink } from "lucide-react";

const lencana = "inline-block rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

export function Status({ baris }: { baris: Lowongan }) {
  const status = baris.hasil.some((h) => h.status === "cocok") ? "cocok" : baris.hasil.length ? "cek" : null;
  return <span className={cn(lencana, status === "cocok" ? "bg-ok-soft text-ok" : status === "cek" ? "bg-warn-soft text-warn" : "bg-surface text-muted")}>{status ? NAMA_STATUS[status] : "Tidak di hasil terakhir"}</span>;
}

export const Baru = () => <span className={cn(lencana, "bg-accent-soft text-accent")}>Baru</span>;

export const Tahap = ({ baris }: { baris: Lowongan }) => baris.lamaran && <span className={cn(lencana, "bg-accent text-white")}>{NAMA_TAHAP[baris.lamaran.tahap]}</span>;

/** Yang perlu ditindaklanjuti menurut Gmail. */
export const Tindakan = ({ baris }: { baris: Lowongan }) => {
  const teks = usulanTahap(baris) ? "Ada kabar" : hariTanpaKabar(baris) !== null ? "Perlu follow up" : null;
  return teks && <span className={cn(lencana, "bg-accent-soft text-accent ring-1 ring-accent/30")}>{teks}</span>;
};

export const Gagal = ({ pesan, onRetry }: { pesan: string; onRetry: () => void }) => (
  <div className="flex flex-col items-start gap-3 p-6">
    <p role="alert">{pesan}</p>
    <Button variant="outline" onClick={onRetry}>
      Coba lagi
    </Button>
  </div>
);

export const IsiSaldo = () => (
  <Button asChild variant="outline" className="self-start">
    <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noreferrer">Isi saldo <ExternalLink /></a>
  </Button>
);

/** Kalau penyebabnya saldo API habis, tombol isi saldonya ikut tampil. */
export const Galat = ({ pesan }: { pesan?: string }) =>
  pesan && (
    <div className="flex flex-col gap-2">
      <p role="alert" className="text-danger">{pesan}</p>
      {pesan.includes(SALDO_HABIS) && <IsiSaldo />}
    </div>
  );

export const tanggal = (hari: string) => new Date(`${hari}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Waktu ISO, misalnya "30 Des 14.05". */
export const waktu = (iso: string) => new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const umur = (posting: string) => (umurHari(posting) === 0 ? "hari ini" : `${umurHari(posting)} hari lalu`);
