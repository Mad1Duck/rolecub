import type { StatusAi } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { Copy, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { waktu } from "@/components";
import { attempt } from "@/useLoad";

export const MINTA_NILAI = "Nilai semua lowongan yang belum dinilai di Rolecub dengan CV-ku.";

export const salinPerintah = (teks: string) =>
  void navigator.clipboard.writeText(teks).then(() => toast.success("Perintah tersalin. Tempel di aplikasi Claude."), () => toast.error("Tidak bisa menyalin"));

const PasangManual = () => (
  <>
    Di aplikasi Claude, buka <strong className="font-semibold">Settings</strong>, lalu <strong className="font-semibold">Extensions</strong>. Seret berkas ini ke sana dan klik <strong className="font-semibold">Install</strong>.
    <Button variant="outline" className="mt-2 flex" onClick={() => void attempt(() => api("/ai/sambungan/berkas"))}>Tampilkan berkasnya</Button>
  </>
);

/** Memakai aplikasi Claude dengan langganan bulanannya, sebagai pengganti API key. */
export function Sambungan({ ai, sibuk, jalankan }: { ai: StatusAi; sibuk: boolean; jalankan: (kerja: () => Promise<StatusAi>, pesan?: string) => Promise<boolean> }) {
  const { aktif, terdaftar, terakhir } = ai.sambungan;
  return (
    <section aria-label="Aplikasi Claude" className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <Sparkles className="size-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Aplikasi Claude</h3>
          <p className="text-[13px] text-muted">{!aktif ? "Memakai langganan bulanan Claude, tanpa API key." : terakhir ? `Terakhir dipakai ${waktu(terakhir)}` : "Menyala, belum pernah dipakai"}</p>
        </div>
        <Button variant={aktif ? "outline" : "default"} disabled={sibuk} onClick={() => void jalankan(() => api<StatusAi>("/ai/sambungan", { aktif: !aktif }, "PUT"))}>
          {aktif ? "Matikan" : "Sambungkan"}
        </Button>
      </div>
      {aktif && (
        <ol className="list-decimal space-y-2.5 pl-5 text-[15px] leading-normal marker:text-muted">
          <li>{terdaftar ? <>Rolecub sudah didaftarkan di aplikasi Claude. Kalau Claude sedang terbuka, klik kanan ikonnya di dekat jam, pilih <strong className="font-semibold">Quit</strong>, lalu buka lagi.</> : <PasangManual />}</li>
          <li>
            Kirim perintah di Claude, misalnya: {MINTA_NILAI}
            <Button variant="outline" className="mt-2 flex" onClick={() => salinPerintah(MINTA_NILAI)}><Copy /> Salin perintah</Button>
          </li>
        </ol>
      )}
      {aktif && terdaftar && (
        <details>
          <summary className="cursor-pointer text-[15px] font-medium">Rolecub tidak muncul di Claude?</summary>
          <div className="mt-2 text-[15px] leading-normal"><PasangManual /></div>
        </details>
      )}
      {aktif && <p className="text-[13px] text-muted">Rolecub harus tetap terbuka. Claude bisa membaca CV dan lowonganmu, menyimpan nilai dan draf, dan membuka formulirnya di sini. Ia tidak bisa membaca emailmu atau mengirim lamaran.</p>}
    </section>
  );
}
