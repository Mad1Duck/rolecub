import { type Draf, GAYA_SURAT, type GayaSurat } from "@rolecub/core";
import { api, Button, cn, isian } from "@rolecub/ui";
import { Copy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Gagal } from "@/components";
import { useLoad } from "@/useLoad";
import { mintaClaude } from "./Sambungan";

const JEDA_MS = 800;
const kolom = cn(isian, "block field-sizing-content w-full resize-none py-2.5 leading-normal lg:text-[15px]");

function Salin({ teks, nama }: { teks: string; nama: string }) {
  return (
    <button
      type="button"
      disabled={!teks.trim()}
      aria-label={`Salin ${nama}`}
      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-semibold text-accent hover:bg-accent-soft disabled:invisible"
      onClick={() => void navigator.clipboard.writeText(teks).then(() => toast.success("Tersalin"), () => toast.error("Tidak bisa menyalin"))}>
      <Copy className="size-3.5" /> Salin
    </button>
  );
}

function Isian({ id, draf, ubahSurat }: { id: string; draf: Draf; ubahSurat: boolean }) {
  const [nilai, setNilai] = useState({ surat: draf.surat, isi: draf.jawaban.map((j) => j.isi) });
  const [keadaan, setKeadaan] = useState("");
  const terbaru = useRef(nilai);
  terbaru.current = nilai;
  const dikirim = useRef(nilai);

  const kirim = useCallback(async () => {
    const isi = terbaru.current;
    const sebelumnya = dikirim.current;
    if (isi === sebelumnya) return;
    dikirim.current = isi;
    setKeadaan("Menyimpan");
    try {
      await api(`/ai/draf/${id}`, isi, "PUT");
      setKeadaan("Tersimpan");
    } catch (error) {
      if (dikirim.current === isi) dikirim.current = sebelumnya;
      setKeadaan("Gagal disimpan");
      toast.error(error instanceof Error ? error.message : "Gagal disimpan");
    }
  }, [id]);
  useEffect(() => {
    const timer = setTimeout(kirim, JEDA_MS);
    return () => clearTimeout(timer);
  }, [nilai, kirim]);
  useEffect(() => {
    const sembunyi = () => document.visibilityState === "hidden" && void kirim();
    document.addEventListener("visibilitychange", sembunyi);
    return () => {
      document.removeEventListener("visibilitychange", sembunyi);
      void kirim();
    };
  }, [kirim]);

  const ubah = (i: number, teks: string) => setNilai((n) => ({ ...n, isi: n.isi.map((x, j) => (j === i ? teks : x)) }));
  const kurang = draf.jawaban.filter((j, i) => j.wajib && !nilai.isi[i]!.trim()).length;

  return (
    <div className="flex flex-col gap-5">
      <p className="flex flex-wrap justify-between gap-2 text-muted">
        {draf.usang ? "Disusun dengan CV lama." : kurang ? `${kurang} pertanyaan wajib perlu kamu isi.` : "Periksa dulu, lalu salin ke formulirnya."}
        <span role="status">{keadaan}</span>
      </p>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <label htmlFor={`surat-${id}`} className="font-semibold">Surat lamaran</label>
          <Salin teks={nilai.surat} nama="surat lamaran" />
        </div>
        <textarea id={`surat-${id}`} className={kolom} maxLength={20_000} value={nilai.surat} onChange={(e) => setNilai((n) => ({ ...n, surat: e.target.value }))} />
        {ubahSurat && nilai.surat.trim() && (
          <div role="group" aria-label="Ubah surat dengan Claude" className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(GAYA_SURAT) as GayaSurat[]).map((gaya) => (
              // suntingan terakhir disimpan dulu, supaya Claude mengubah surat yang terlihat
              <Button key={gaya} variant="outline" onClick={() => void kirim().then(() => mintaClaude({ jenis: "surat", id, gaya }))}>{GAYA_SURAT[gaya]}</Button>
            ))}
          </div>
        )}
      </div>
      {draf.jawaban.map((j, i) => {
        const teks = nilai.isi[i]!;
        const kode = `jawab-${id}-${i}`;
        return (
          <div key={i}>
            <div className="mb-1.5 flex items-start justify-between gap-3">
              <label htmlFor={kode} className="font-semibold">
                {j.label} {!j.wajib && <span className="font-normal text-muted">(opsional)</span>}
              </label>
              <Salin teks={teks} nama={j.label} />
            </div>
            {j.pilihan.length && !j.banyak ? (
              <select id={kode} className={cn(isian, "h-10 w-full")} value={teks} onChange={(e) => ubah(i, e.target.value)}>
                <option value="">Belum dipilih</option>
                {j.pilihan.map((p) => <option key={p}>{p}</option>)}
              </select>
            ) : (
              <textarea id={kode} rows={1} className={cn(kolom, "min-h-11")} maxLength={10_000} value={teks} onChange={(e) => ubah(i, e.target.value)} />
            )}
            {j.banyak && <p className="mt-1.5 text-[13px] text-muted">Pilihan: {j.pilihan.join(", ")}</p>}
            {!teks.trim() && j.tanya && <p className="mt-1.5 text-warn">{j.tanya}</p>}
          </div>
        );
      })}
      {!draf.formulir && <p className="text-muted">Pertanyaan formulir perusahaan ini tidak bisa dibaca dari sini, jadi hanya surat lamarannya yang disiapkan.</p>}
    </div>
  );
}

export function BahanLamaran({ id, ubahSurat }: { id: string; ubahSurat: boolean }) {
  const { data, error, reload } = useLoad<{ draf: Draf | null }>(`/ai/draf/${id}`);
  if (error) return <Gagal pesan={error} onRetry={reload} />;
  if (!data?.draf) return null;
  return (
    <section aria-label="Bahan lamaran" className="rounded-xl border p-5">
      <h3 className="mb-3 text-[17px] font-bold">Bahan lamaran</h3>
      <Isian id={id} draf={data.draf} ubahSurat={ubahSurat} />
    </section>
  );
}
