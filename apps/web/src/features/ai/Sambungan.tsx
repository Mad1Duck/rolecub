import type { MintaClaude, StatusAi } from "@rolecub/core";
import { api, Button, cn } from "@rolecub/ui";
import { Sparkles } from "lucide-react";
import { waktu } from "@/components";
import { attempt } from "@/useLoad";

/** Membuka aplikasi Claude dengan perintah yang sudah terisi. */
export const mintaClaude = (isi: MintaClaude, onUbah?: (ai: StatusAi) => void) =>
  attempt(async () => {
    const ai = await api<StatusAi>("/ai/sambungan/minta", isi);
    onUbah?.(ai);
  }, "Tekan Enter di Claude untuk mulai");

const JALUR = [
  { utama: true, nama: "Langganan Claude", biaya: "Tanpa biaya tambahan. Tekan Enter di Claude untuk mulai." },
  { utama: false, nama: "Saldo API", biaya: "Dibayar per pemakaian dari saldo API. Berjalan langsung di sini." },
];

/** Dari mana tombol AI mengambil jatahnya. Hanya perlu kalau keduanya terpasang. */
export const PilihJalur = ({ ai, sibuk, onPilih }: { ai: StatusAi; sibuk?: boolean; onPilih: (kerja: () => Promise<StatusAi>) => void }) => (
  <div className="flex flex-col gap-1.5">
    <div role="group" aria-label="Tombol AI memakai" className="grid grid-cols-2 gap-1 rounded-lg border bg-white p-1">
      {JALUR.map(({ utama, nama }) => {
        const dipilih = ai.sambungan.utama === utama;
        return (
          <button key={nama} type="button" disabled={sibuk} aria-pressed={dipilih} className={cn("min-h-8 cursor-pointer rounded-md px-2 text-[13px] font-semibold", dipilih ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface hover:text-ink")} onClick={() => dipilih || onPilih(() => api<StatusAi>("/ai/sambungan/jalur", { utama }, "PUT"))}>
            {nama}
          </button>
        );
      })}
    </div>
    <p className="text-[13px] text-muted">{JALUR.find((j) => j.utama === ai.sambungan.utama)!.biaya}</p>
  </div>
);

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
          <li>Pakai tombol <strong className="font-semibold">Nilai</strong> di atas daftar atau <strong className="font-semibold">Siapkan lamaran</strong> di lowongannya. Claude terbuka dengan perintah yang sudah terisi, lalu kamu tekan Enter.</li>
        </ol>
      )}
      {aktif && ai.siap && (
        <div className="flex flex-col gap-2">
          <p className="font-semibold">Tombol AI memakai</p>
          <PilihJalur ai={ai} sibuk={sibuk} onPilih={(kerja) => void jalankan(kerja)} />
        </div>
      )}
      {aktif && terdaftar && (
        <details>
          <summary className="cursor-pointer text-[15px] font-medium">Rolecub tidak muncul di Claude?</summary>
          <div className="mt-2 text-[15px] leading-normal"><PasangManual /></div>
        </details>
      )}
      {aktif && <p className="text-[13px] text-muted">Rolecub harus tetap terbuka. Claude bisa membaca CV dan lowonganmu, menyimpan nilai dan draf, memberi bintang, mengubah tahap, mengusulkan kriteria, dan membuka formulirnya di sini. Kriteria baru berlaku setelah kamu setujui. Ia tidak bisa membaca emailmu, menghapus data, atau mengirim lamaran.</p>}
    </section>
  );
}
