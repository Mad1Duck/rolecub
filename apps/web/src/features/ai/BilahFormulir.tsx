import { type StatusLamar, TINGGI_BILAH } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";
import { attempt } from "@/useLoad";

function keterangan(l: NonNullable<StatusLamar>) {
  if (l.keadaan === "memuat") return "Membuka dan mengisi formulir";
  if (l.keadaan === "terkirim") return "Lamaran terkirim. Tahapnya sudah diubah ke Dilamar.";
  if (l.pesan) return l.pesan;
  const terisi = `${l.terisi} kolom terisi`;
  return l.kosong.length ? `${terisi}, ${l.kosong.length} wajib masih kosong: ${l.kosong.join(", ")}` : `${terisi}. Periksa, lalu kirim dari formulirnya.`;
}

/** Menutupi aplikasi selagi formulir perusahaan tampil di bawahnya. */
export function BilahFormulir({ lamar, onTerkirim }: { lamar: NonNullable<StatusLamar>; onTerkirim: () => void }) {
  const selesai = lamar.keadaan === "terkirim";
  const tutup = () => attempt(() => api("/lamar", undefined, "DELETE"));
  // halaman di belakangnya tidak ikut tergulir
  useEffect(() => {
    document.documentElement.style.overflow = "hidden";
    return () => void (document.documentElement.style.overflow = "");
  }, []);
  return (
    <div className="fixed inset-0 z-50 bg-white">
      <div className="flex items-center gap-3 border-b px-4" style={{ height: TINGGI_BILAH }}>
        <Button variant="outline" onClick={() => void tutup()}>
          <ArrowLeft /> <span className="max-sm:hidden">Kembali</span>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {lamar.judul}, <span className="font-normal">{lamar.perusahaan}</span>
          </p>
          <p role="status" title={lamar.kosong.join("\n")} className={`truncate text-[13px] ${lamar.keadaan === "gagal" ? "text-danger" : selesai ? "text-ok" : lamar.kosong.length ? "text-warn" : "text-muted"}`}>
            {keterangan(lamar)}
          </p>
        </div>
        {!selesai && (
          <>
            <Button variant="outline" className="max-md:hidden" disabled={lamar.keadaan !== "siap"} onClick={() => void attempt(() => api("/lamar/ulang"))}>
              Isi yang kosong
            </Button>
            <Button disabled={lamar.keadaan === "memuat"} onClick={() => (onTerkirim(), void tutup())}>
              Sudah terkirim
            </Button>
          </>
        )}
      </div>
      <p className="p-6 text-muted">{lamar.keadaan === "gagal" ? "Buka lowongannya lewat tombol Buka lowongan di halaman detail." : "Memuat formulir"}</p>
    </div>
  );
}
