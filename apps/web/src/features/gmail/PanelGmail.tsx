import type { EmailTerlacak, StatusGmail } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { Gagal, Galat, waktu } from "@/components";
import { Panel } from "@/components/Panel";
import { useKerja, useLoad } from "@/useLoad";
import { DaftarEmail } from "./DaftarEmail";

function Kotak({ gmail }: { gmail: StatusGmail }) {
  const { data, error, reload } = useLoad<EmailTerlacak[]>("/gmail/email", gmail.versi);
  if (error) return <Gagal pesan={error} onRetry={reload} />;
  if (!data) return null;
  if (data.length) return <DaftarEmail email={data} />;
  if (gmail.memeriksa) return null;
  return <p className="text-[15px] leading-normal">Belum ada email. Yang tampil di sini hanya email dengan perusahaan yang lowongannya sudah kamu tandai Dilamar.</p>;
}

/** Sambungan Gmail di aplikasi desktop. Izinnya hanya membaca. */
export function PanelGmail({ gmail, onUbah, onTutup }: { gmail: StatusGmail; onUbah: (gmail: StatusGmail) => void; onTutup: () => void }) {
  const { sibuk, galat, jalankan } = useKerja();
  const minta = (alamat: string, method: "POST" | "DELETE") => jalankan(async () => onUbah(await api<StatusGmail>(alamat, undefined, method)));

  return (
    <Panel judul="Email" lebar={!!gmail.alamat} onTutup={onTutup}>
      <Galat pesan={galat || gmail.pesan} />
      {gmail.alamat ? (
        <>
          <div className="flex items-center gap-3 rounded-xl bg-surface p-4">
            <img src="/google.svg" alt="" className="size-5" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{gmail.alamat}</p>
              <p role="status" className="text-[13px] text-muted">{gmail.memeriksa ? "Memeriksa email" : gmail.diperiksa ? `Diperiksa ${waktu(gmail.diperiksa)}` : "Belum diperiksa"}</p>
            </div>
            {gmail.pesan ? (
              <Button disabled={sibuk} onClick={() => void minta("/gmail/izin", "POST")}>{gmail.menunggu ? "Buka browser lagi" : "Sambungkan lagi"}</Button>
            ) : (
              <Button variant="outline" disabled={sibuk || gmail.memeriksa} onClick={() => void minta("/gmail/periksa", "POST")}>Periksa</Button>
            )}
          </div>
          <Kotak gmail={gmail} />
          <button type="button" disabled={sibuk} className="cursor-pointer self-start rounded-lg px-1 font-medium text-danger" onClick={() => confirm("Putuskan Gmail? Email yang tersimpan di laptop ini ikut dihapus. Emailmu di Gmail tidak berubah.") && void minta("/gmail", "DELETE")}>
            Putuskan Gmail
          </button>
        </>
      ) : (
        <>
          <p className="text-[15px] leading-normal">Balasan dari perusahaan yang kamu lamar muncul di lowongannya, dan kamu diingatkan kalau 7 hari tidak ada kabar.</p>
          {gmail.menunggu && <p role="status" className="text-muted">Beri izin di browser yang baru terbuka.</p>}
          <div className="flex gap-2">
            <Button variant="outline" disabled={sibuk} onClick={() => void minta("/gmail/izin", "POST")}>
              <img src="/google.svg" alt="" className="size-5" /> {gmail.menunggu ? "Buka browser lagi" : "Sambungkan Gmail"}
            </Button>
            {gmail.menunggu && <Button variant="outline" onClick={() => void minta("/gmail/izin", "DELETE")}>Batal</Button>}
          </div>
        </>
      )}
      <p className="text-[13px] text-muted">Rolecub hanya bisa membaca, tidak bisa mengirim atau menghapus. Email disimpan di laptop ini, dan baru dikirim ke Claude saat kamu meminta draf follow up.</p>
    </Panel>
  );
}
