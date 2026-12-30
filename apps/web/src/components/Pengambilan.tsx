import { type StatusRadar } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { desktop } from "@/desktop";
import { attempt } from "@/useLoad";
import { useLive } from "@/useLive";

const jam = (waktu: string) => new Date(waktu).toLocaleString("id-ID", { weekday: "long", hour: "2-digit", minute: "2-digit" });

function kalimat(s: StatusRadar) {
  if (s.sinkron && s.berjalan) return "Menyamakan dengan server";
  if (s.sinkron && s.gagal) return s.gagal;
  if (s.berjalan) return `${s.kemajuan} · hasil sementara`;
  if (s.gagal) return `Pengambilan gagal: ${s.gagal}${s.cobaLagi ? ` Dicoba lagi ${jam(s.cobaLagi)}.` : ""}`;
  const terakhir = s.selesai ? `Diperbarui ${jam(s.selesai)}` : "Belum pernah diambil";
  return `${terakhir} · ${s.berikutnya ? `berikutnya ${jam(s.berikutnya)}` : "otomatis mati"}`;
}

/** Keadaan pengambilan, langsung dari server. Tombolnya hanya di aplikasi desktop: di server, jadwalnya dipakai bersama. `onHasil` dipanggil tiap ada hasil baru di database. */
export function Pengambilan({ onHasil }: { onHasil: () => void }) {
  const { data, setData, tersambung } = useLive<StatusRadar>("/radar");
  const sebelumnya = useRef<string>(undefined);

  useEffect(() => {
    if (!data) return;
    const tanda = `${data.selesai} ${data.tersimpan}`;
    if (sebelumnya.current !== undefined && sebelumnya.current !== tanda) onHasil();
    sebelumnya.current = tanda;
  }, [data, onHasil]);

  const berjalan = data?.berjalan ?? false;
  const gagal = !tersambung || (!berjalan && !!data?.gagal);
  const [kerja, diam] = data?.sinkron ? ["Memperbarui", "Perbarui"] : ["Mengambil", "Ambil"];
  return (
    <>
      <p role="status" className={`order-last w-full text-[13px] lg:order-none lg:w-auto lg:flex-1 lg:text-right ${gagal ? "text-danger" : "text-muted"}`}>
        {!tersambung ? "Sambungan terputus, menyambung ulang" : data ? kalimat(data) : ""}
      </p>
      {desktop && <Button variant="outline" className="max-lg:px-2.5" disabled={berjalan || !tersambung || !data} onClick={() => void attempt(async () => setData(await api<StatusRadar>("/radar")))}>
        <RefreshCw className={berjalan ? "animate-spin motion-reduce:animate-none" : ""} /> <span className="max-sm:sr-only">{berjalan ? kerja : diam}</span>
      </Button>}
    </>
  );
}
