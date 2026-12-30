import type { StatusGmail } from "@rolecub/core";
import { api, Button } from "@rolecub/ui";
import { useRef } from "react";
import { Galat, waktu } from "@/components";
import { Panel } from "@/components/Panel";
import { useKerja } from "@/useLoad";

const Tautan = ({ href, children }: { href: string; children: string }) => (
  <a className="font-medium text-accent underline" href={href} target="_blank" rel="noreferrer">{children}</a>
);

/** Sambungan Gmail di aplikasi desktop. Izinnya hanya membaca. */
export function PanelGmail({ gmail, onUbah, onTutup }: { gmail: StatusGmail; onUbah: (gmail: StatusGmail) => void; onTutup: () => void }) {
  const pilih = useRef<HTMLInputElement>(null);
  const { sibuk, galat, jalankan } = useKerja();
  const minta = (alamat: string, method: "POST" | "PUT" | "DELETE", isi?: unknown) => jalankan(async () => onUbah(await api<StatusGmail>(alamat, isi, method)));
  const pasang = (berkas?: File) =>
    berkas &&
    void jalankan(async () => {
      if (berkas.size > 20_000) throw new Error("Pilih berkas JSON dari client jenis Desktop app");
      const isi = await berkas.text().then(JSON.parse).catch(() => { throw new Error("Berkas ini bukan JSON dari Google"); });
      onUbah(await api<StatusGmail>("/gmail/klien", isi, "PUT"));
    });

  return (
    <Panel judul="Email" onTutup={onTutup}>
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
          <button type="button" disabled={sibuk} className="cursor-pointer self-start rounded-lg px-1 font-medium text-danger" onClick={() => confirm("Putuskan Gmail? Email yang tersimpan di laptop ini ikut dihapus. Emailmu di Gmail tidak berubah.") && void minta("/gmail", "DELETE")}>
            Putuskan Gmail
          </button>
        </>
      ) : (
        <>
          <p className="text-[15px] leading-normal">Balasan dari perusahaan yang kamu lamar muncul di lowongannya, dan kamu diingatkan kalau 7 hari tidak ada kabar.</p>
          {gmail.klien ? (
            <>
              {gmail.menunggu && <p role="status" className="text-muted">Beri izin di browser yang baru terbuka.</p>}
              <div className="flex gap-2">
                <Button variant="outline" disabled={sibuk} onClick={() => void minta("/gmail/izin", "POST")}>
                  <img src="/google.svg" alt="" className="size-5" /> {gmail.menunggu ? "Buka browser lagi" : "Sambungkan Gmail"}
                </Button>
                {gmail.menunggu && <Button variant="outline" onClick={() => void minta("/gmail/izin", "DELETE")}>Batal</Button>}
              </div>
            </>
          ) : (
            <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-normal marker:text-muted">
              <li>Buat project di Google Cloud, lalu <Tautan href="https://console.cloud.google.com/apis/library/gmail.googleapis.com">aktifkan Gmail API</Tautan>.</li>
              <li>Isi <Tautan href="https://console.cloud.google.com/auth/audience">Audience</Tautan>: External, lalu tambahkan emailmu di Test users.</li>
              <li>Buat <Tautan href="https://console.cloud.google.com/auth/clients">OAuth client</Tautan> jenis Desktop app, lalu unduh JSON-nya.</li>
            </ol>
          )}
          <input ref={pilih} type="file" accept="application/json,.json" className="hidden" aria-label="Berkas JSON dari Google" onChange={(e) => (pasang(e.target.files?.[0]), (e.target.value = ""))} />
          {gmail.klien ? (
            <button type="button" disabled={sibuk} className="cursor-pointer self-start rounded-lg px-1 font-medium text-accent" onClick={() => pilih.current!.click()}>Ganti berkas dari Google</button>
          ) : (
            <Button className="self-start" disabled={sibuk} onClick={() => pilih.current!.click()}>Pilih berkas JSON</Button>
          )}
        </>
      )}
      <p className="text-[13px] text-muted">Rolecub hanya bisa membaca, tidak bisa mengirim atau menghapus. Email disimpan di laptop ini, dan baru dikirim ke Claude saat kamu meminta draf follow up.</p>
    </Panel>
  );
}
