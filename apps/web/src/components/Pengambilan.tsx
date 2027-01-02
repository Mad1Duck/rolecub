import { MACET, type StatusRadar } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { desktop } from "@/desktop";
import { attempt } from "@/useLoad";
import { useLive } from "@/useLive";
import { RincianPengambilan } from "./RincianPengambilan";

const jam = (waktu: string) => new Date(waktu).toLocaleString("id-ID", { weekday: "long", hour: "2-digit", minute: "2-digit" });

type Keadaan = { warna: "jalan" | "diam" | "masalah"; teks: string };

function keadaan(s: StatusRadar, macet: boolean): Keadaan {
  if (s.sinkron) {
    if (s.berjalan) return { warna: "jalan", teks: "Menyamakan dengan server" };
    if (s.gagal) return { warna: "masalah", teks: s.gagal };
    if (s.server) return keadaan(s.server, macet);
  }
  if (macet) return { warna: "masalah", teks: s.berjalan ? `Pengambilan terhenti, tidak ada kemajuan sejak ${jam(s.kabar!)}` : `Jadwal ${jam(s.berikutnya!)} terlewat, pengambilan di server mati` };
  if (s.berjalan) return { warna: "jalan", teks: `Sedang berjalan · ${s.kemajuan}` };
  if (s.gagal) return { warna: "masalah", teks: `Pengambilan gagal: ${s.gagal}${s.cobaLagi ? ` Dicoba lagi ${jam(s.cobaLagi)}.` : ""}` };
  const terakhir = s.selesai ? `Selesai ${jam(s.selesai)}` : "Belum pernah diambil";
  return { warna: "diam", teks: `${terakhir} · ${s.berikutnya ? `berikutnya ${jam(s.berikutnya)}` : "otomatis mati"}` };
}

const WARNA = { jalan: "bg-accent animate-pulse motion-reduce:animate-none", diam: "bg-muted opacity-50", masalah: "bg-danger" };

/** Pekerja yang mati tidak bisa mengabari, jadi lamanya sejak kemajuan terakhir atau jadwalnya dihitung di sini, tanpa bertanya ke server. */
function useMacet(sejak?: string | null) {
  const [macet, setMacet] = useState(false);
  useEffect(() => {
    const sisa = sejak ? Date.parse(sejak) + MACET - Date.now() : Infinity;
    setMacet(sisa <= 0);
    if (sisa <= 0 || sisa === Infinity) return;
    const tunggu = window.setTimeout(() => setMacet(true), sisa);
    return () => clearTimeout(tunggu);
  }, [sejak]);
  return macet;
}

/** Keadaan pengambilan, langsung dari server. Tombolnya hanya di aplikasi desktop: di server, jadwalnya dipakai bersama. `onHasil` dipanggil tiap ada hasil baru di database. */
export function Pengambilan({ onHasil }: { onHasil: () => void }) {
  const { data, setData, tersambung } = useLive<StatusRadar>("/radar");
  const sebelumnya = useRef<string>(undefined);
  const [buka, setBuka] = useState(false);

  useEffect(() => {
    if (!data) return;
    const tanda = `${data.selesai} ${data.tersimpan}`;
    if (sebelumnya.current !== undefined && sebelumnya.current !== tanda) onHasil();
    sebelumnya.current = tanda;
  }, [data, onHasil]);

  const berjalan = data?.berjalan ?? false;
  const pengambilan = data?.server ?? data;
  const macet = useMacet(pengambilan?.berjalan ? pengambilan.kabar : pengambilan?.berikutnya);
  const kini: Keadaan | undefined = !tersambung ? { warna: "masalah", teks: "Sambungan terputus, menyambung ulang" } : data && keadaan(data, macet);
  const [kerja, diam] = data?.sinkron ? ["Memperbarui", "Perbarui"] : ["Mengambil", "Ambil"];
  return (
    <>
      <p role="status" className={`order-last w-full text-[13px] lg:order-none lg:w-auto lg:flex-1 lg:text-right ${kini?.warna === "masalah" ? "text-danger" : "text-muted"}`}>
        {kini && <span aria-hidden className={`mr-2 inline-block size-2 rounded-full align-middle ${WARNA[kini.warna]}`} />}
        {kini?.teks}
        {pengambilan?.rincian && <> <button type="button" className="cursor-pointer font-semibold whitespace-nowrap text-accent underline" onClick={() => setBuka(true)}>Rincian</button></>}
      </p>
      {desktop && <Button variant="outline" className="max-lg:px-2.5" disabled={berjalan || !tersambung || !data} onClick={() => void attempt(async () => {
        const baru = await api<StatusRadar>("/radar");
        setData(baru);
        // yang sedang berjalan langsung diperlihatkan kemajuannya
        if ((baru.server ?? baru).berjalan) setBuka(true);
      })}>
        <RefreshCw className={berjalan ? "animate-spin motion-reduce:animate-none" : ""} /> <span className="max-sm:sr-only">{berjalan ? kerja : diam}</span>
      </Button>}
      {buka && pengambilan && kini && <RincianPengambilan status={pengambilan} ringkas={kini.teks} macet={macet} onTutup={() => setBuka(false)} />}
    </>
  );
}
