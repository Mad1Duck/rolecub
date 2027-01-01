import type { StatusPembaruan } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { useState } from "react";
import { useLive } from "@/useLive";
import { useKerja } from "@/useLoad";

/** Versi aplikasi desktop dan tombol untuk mengecek pembaruan tanpa menunggu pengecekan berkala. */
export function VersiAplikasi() {
  const { data: p, setData } = useLive<StatusPembaruan>("/pembaruan");
  const [hasil, setHasil] = useState<"terbaru" | "ada">();
  const { sibuk, galat, jalankan } = useKerja();
  if (!p) return null;
  const cek = () =>
    void jalankan(async () => {
      setHasil(undefined);
      const baru = await api<StatusPembaruan>("/pembaruan/cek");
      setData(baru);
      setHasil(baru.siap || baru.mengunduh ? "ada" : "terbaru");
    });
  const kabar = galat || (p.siap ? `Versi ${p.siap} siap dipasang.` : p.mengunduh ? `Versi ${p.mengunduh} sedang diunduh.` : sibuk ? "Mengecek" : hasil === "terbaru" ? "Sudah versi terbaru." : hasil ? "Unduhannya terputus. Coba lagi." : "");
  return (
    <div className="flex min-h-13 items-center justify-between gap-3 rounded-xl bg-surface py-2 pr-2 pl-4">
      <div>
        <p className="font-medium">Rolecub {p.versi}</p>
        <p role="status" className={galat ? "text-[13px] text-danger" : "text-[13px] text-muted"}>{kabar}</p>
      </div>
      {p.siap ? (
        <Button variant="outline" disabled={sibuk} onClick={() => void jalankan(() => api("/pembaruan"))}>Mulai ulang</Button>
      ) : (
        p.bisa && <Button variant="outline" disabled={sibuk || !!p.mengunduh} onClick={cek}>Cek pembaruan</Button>
      )}
    </div>
  );
}
