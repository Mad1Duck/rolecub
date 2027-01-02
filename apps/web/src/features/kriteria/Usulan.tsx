import { type Beda, bedaKriteria, type Kriteria, LABEL_UMUR, type StatusAi, type UsulanKriteria } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { Sparkles } from "lucide-react";
import { Galat } from "@/components";
import { useKerja } from "@/useLoad";
import { mintaClaude } from "../ai/Sambungan";

const JENIS: Record<Beda["jenis"], string> = { baru: "pencarian baru", dihapus: "pencarian dihapus", berubah: "" };

const Kata = ({ tanda, hapus, isi }: { tanda: string; hapus?: boolean; isi: string[] }) =>
  isi.length > 0 && (
    <div className="flex gap-3">
      <dt className="w-16 shrink-0 text-muted">{tanda}</dt>
      <dd className={hapus ? "min-w-0 text-muted line-through" : "min-w-0 font-medium text-accent"}>{isi.join(", ")}</dd>
    </div>
  );

/** Usulan dari aplikasi Claude. Bedanya dihitung di sini dari kriteria yang sebenarnya akan disimpan, bukan dari keterangan Claude. */
export function Usulan({ usulan, kriteria, onUbah, onSetuju, onSesuaikan }: { usulan: UsulanKriteria; kriteria: Kriteria; onUbah: (ai: StatusAi) => void; onSetuju: () => void; onSesuaikan: () => void }) {
  const { sibuk, galat, jalankan } = useKerja();
  const putuskan = (method: "PUT" | "DELETE", selesai: string) => jalankan(async () => onUbah(await api<StatusAi>(`/ai/usulan/${usulan.id}`, undefined, method)), selesai);
  return (
    <section aria-label="Usulan Claude" className="flex flex-col gap-4 rounded-xl bg-surface p-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-accent" /> Usulan Claude</h3>
        <ul className="mt-2 list-disc space-y-1 pl-4.5 text-[15px] leading-normal marker:text-muted">
          {usulan.alasan.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      </div>
      {bedaKriteria(kriteria, usulan.kriteria).map((b) => (
        <div key={b.nama ?? ""} className="flex flex-col gap-2.5 rounded-lg border bg-white p-3 text-[15px] leading-normal">
          {b.nama && <h4 className="font-semibold">{b.nama}{JENIS[b.jenis] && <span className={b.jenis === "dihapus" ? "font-normal text-danger" : "font-normal text-muted"}>, {JENIS[b.jenis]}</span>}</h4>}
          {b.ubah.map((x) => ({ ...x, tunggal: x.label === LABEL_UMUR })).map((u) => (
            <div key={u.label}>
              <p className="text-[13px] font-semibold text-muted">{u.label}</p>
              <dl className="mt-0.5"><Kata tanda={u.tunggal && u.hapus.length ? "Menjadi" : "Tambah"} isi={u.tambah} /><Kata tanda={u.tunggal ? "Dari" : "Hapus"} hapus isi={u.hapus} /></dl>
            </div>
          ))}
        </div>
      ))}
      <p className={usulan.layak ? "text-warn" : "text-muted"}>
        {usulan.hilang ? `${usulan.hilang} lowongan yang sekarang tampil tidak akan muncul lagi${usulan.layak ? `, termasuk ${usulan.layak} yang skornya 60 ke atas` : ""}. Yang berbintang atau sudah dilamar tetap ada.` : "Tidak ada lowongan yang hilang dari daftar."}
      </p>
      <Galat pesan={galat} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={sibuk} onClick={() => void putuskan("DELETE", "Usulan ditolak")}>Tolak</Button>
        <Button type="button" variant="outline" disabled={sibuk} onClick={onSesuaikan}>Sesuaikan dulu</Button>
        <Button type="button" disabled={sibuk} onClick={() => void putuskan("PUT", "Kriteria baru berlaku").then((ok) => ok && onSetuju())}>{sibuk ? "Menyimpan" : "Setujui"}</Button>
      </div>
    </section>
  );
}

export const MintaUsulan = ({ onUbah }: { onUbah: (ai: StatusAi) => void }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl bg-surface p-4">
    <p className="text-muted">Claude bisa mengusulkan perubahan dari CV dan skor lowonganmu. Kamu yang menyetujuinya.</p>
    <Button type="button" variant="outline" className="shrink-0" onClick={() => void mintaClaude({ jenis: "kriteria" }, onUbah)}><Sparkles /> Minta usulan</Button>
  </div>
);
