import type { Pengguna, StatusAkun } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { CircleUser } from "lucide-react";
import { useState } from "react";
import { Galat } from "@/components";
import { Panel } from "@/components/Panel";
import { desktop } from "@/desktop";
import { useLive } from "@/useLive";
import { useKerja } from "@/useLoad";
import { SumberLowongan } from "./SumberLowongan";
import { VersiAplikasi } from "./VersiAplikasi";

/** `akun` = pengguna di browser. Di aplikasi desktop akunnya boleh kosong. */
export function TombolAkun({ akun }: { akun?: Pengguna }) {
  const { data: status, setData } = useLive<StatusAkun>(desktop ? "/akun" : null);
  const [buka, setBuka] = useState(false);
  const { sibuk, galat, jalankan } = useKerja();
  const pengguna = akun ?? status?.akun;
  const siapa = pengguna?.nama;
  if (!siapa && !status?.tersedia) return null;

  const minta = (alamat: string, method: "POST" | "DELETE", pindah = false) =>
    void jalankan(async () => {
      const baru = await api<StatusAkun>(alamat, undefined, method);
      if (desktop) setData(baru);
      // aplikasi desktop memuat ulang halamannya sendiri sesudah datanya berganti
      else if (pindah) location.assign("/");
    });
  const hapus = () =>
    confirm(`Hapus akun ini? Kriteria dan catatan lamarannya terhapus dari server${desktop ? ", begitu juga CV, penilaian, dan draf akun ini di laptop" : ""}. Tidak bisa dibatalkan.`) && minta("/akun/saya", "DELETE", true);
  const perluMasuk = !siapa || !!status?.pesan;

  return (
    <>
      <Button variant="outline" className="max-lg:px-2.5" onClick={() => setBuka(true)}>
        <CircleUser className={status?.pesan ? "text-danger" : ""} /> <span className="max-w-32 truncate max-sm:sr-only">{siapa ?? "Masuk"}</span>
      </Button>
      {buka && (
        <Panel judul="Akun" onTutup={() => setBuka(false)}>
          {siapa ? <p className="text-[15px]">Masuk sebagai <b>{siapa}</b>.</p> : <p className="text-[15px] leading-normal">Masuk supaya kriteria dan catatan lamaranmu sama di laptop lain dan di web. CV dan API key tetap di laptop ini.</p>}
          <Galat pesan={galat || status?.pesan || ""} />
          {status?.menunggu && <p role="status" className="text-muted">Lanjutkan di browser yang baru terbuka.</p>}
          {pengguna?.pengelola && !perluMasuk && <SumberLowongan />}
          {perluMasuk && (
            <div className="flex gap-2">
              <Button variant="outline" disabled={sibuk} onClick={() => minta("/akun/masuk", "POST")}><img src="/google.svg" alt="" className="size-5" /> {status?.menunggu ? "Buka browser lagi" : "Masuk dengan Google"}</Button>
              {status?.menunggu && <Button variant="outline" onClick={() => minta("/akun/masuk", "DELETE")}>Batal</Button>}
            </div>
          )}
          {desktop && <VersiAplikasi />}
          {siapa && (
            <div className="flex items-center justify-between gap-2">
              <button type="button" disabled={sibuk} className="cursor-pointer rounded-lg px-1 font-medium text-danger" onClick={hapus}>
                Hapus akun
              </button>
              <Button variant="outline" disabled={sibuk} onClick={() => minta("/akun/sesi", "DELETE", true)}>
                Keluar
              </Button>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
