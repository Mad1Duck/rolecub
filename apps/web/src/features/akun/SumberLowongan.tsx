import { namaSistem, type Sumber } from "@rolecub/core";
import { api, Button, Input } from "@rolecub/ui";
import { useState } from "react";
import { Galat } from "@/components";
import { useKerja, useLoad } from "@/useLoad";

/** Hanya untuk pengelola: perusahaan yang selalu ikut diambil server. */
export function SumberLowongan() {
  const { data, error } = useLoad<{ daftar: Sumber[] }>("/sumber");
  const [baru, setBaru] = useState<Sumber[]>();
  const [link, setLink] = useState("");
  const [kabar, setKabar] = useState("");
  const { sibuk, galat, jalankan } = useKerja();
  const daftar = baru ?? data?.daftar;

  const tambah = () =>
    jalankan(async () => {
      setKabar("");
      const hasil = await api<{ jumlah: number; daftar: Sumber[] }>("/sumber", { link });
      setBaru(hasil.daftar);
      setLink("");
      setKabar(`Ditambahkan, ${hasil.jumlah} lowongan terbuka. Yang remote masuk mulai pengambilan berikutnya.`);
    });
  const hapus = ({ sistem, papan }: Sumber) =>
    confirm(`Keluarkan ${papan} dari sumber lowongan?`) &&
    void jalankan(async () => {
      setKabar("");
      setBaru((await api<{ daftar: Sumber[] }>("/sumber/hapus", { sistem, papan })).daftar);
    });

  return (
    <section aria-label="Sumber lowongan" className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), void tambah())}>
        <label htmlFor="sumber" className="font-semibold">Sumber lowongan</label>
        <div className="flex gap-2">
          <Input id="sumber" maxLength={500} autoComplete="off" spellCheck={false} placeholder="https://jobs.lever.co/perusahaan" aria-describedby="sumber-b" value={link} onChange={(e) => setLink(e.target.value)} />
          <Button disabled={sibuk || !link.trim()}>{sibuk ? "Memeriksa" : "Tambah"}</Button>
        </div>
        <p id="sumber-b" className="text-[13px] text-muted">Link halaman karier di Greenhouse, Lever, Ashby, Workable, atau Recruitee. Berlaku untuk semua pengguna. Himalayas, Jobicy, dan Remote OK sudah diambil otomatis.</p>
      </form>
      <Galat pesan={galat || error || ""} />
      {kabar && <p role="status" className="text-[13px]">{kabar}</p>}
      {!!daftar?.length && (
        <ul className="max-h-64 overflow-y-auto">
          {daftar.map((s) => (
            <li key={`${s.sistem}/${s.papan}`} className="flex items-center justify-between gap-3 border-t py-2">
              <span className="min-w-0 truncate"><span className="font-medium">{s.papan}</span> <span className="text-muted">{namaSistem(s.sistem)}</span></span>
              <button type="button" disabled={sibuk} aria-label={`Hapus ${s.papan}`} className="cursor-pointer rounded-lg px-1 font-medium text-danger" onClick={() => hapus(s)}>
                Hapus
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
