import { type EmailLowongan, hariTanpaKabar, type JenisEmail, type Lowongan, NAMA_TAHAP, type StatusAi, type StatusGmail, type Susulan, usulanTahap } from "@rolecub/core";
import { api, Button, cn, Input, isian } from "@rolecub/ui";
import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Gagal, waktu } from "@/components";
import { attempt, useLoad } from "@/useLoad";
import type { Simpan } from "../lowongan/useLowongan";

const JEDA_MS = 800;
const NAMA_JENIS: Record<JenisEmail, string> = { konfirmasi: "Lamaran diterima sistem", interview: "Undangan interview", diterima: "Tawaran kerja", ditolak: "Ditolak", lain: "" };

function FollowUp({ id, susulan, balas, alamat }: { id: string; susulan: Susulan; balas: EmailLowongan["balas"]; alamat: string }) {
  const [isi, setIsi] = useState<Susulan>({ perihal: susulan.perihal, isi: susulan.isi });
  const tersimpan = useRef(isi);
  const terbaru = useRef(isi);
  terbaru.current = isi;
  const simpan = useRef(() => {
    const kini = terbaru.current;
    if (kini === tersimpan.current) return;
    tersimpan.current = kini;
    void attempt(() => api(`/ai/susulan/${id}`, kini, "PUT"));
  }).current;
  useEffect(() => {
    const timer = setTimeout(simpan, JEDA_MS);
    return () => clearTimeout(timer);
  }, [isi, simpan]);
  useEffect(() => simpan, [simpan]);

  // membalas di percakapannya hanya bisa dari Gmail sendiri, jadi teksnya disalin
  const tulis = `https://mail.google.com/mail/?${new URLSearchParams({ authuser: alamat, view: "cm", fs: "1", su: isi.perihal, body: isi.isi })}`;
  return (
    <div className="flex flex-col gap-2">
      {!balas && <Input aria-label="Perihal follow up" maxLength={300} value={isi.perihal} onChange={(e) => setIsi({ ...isi, perihal: e.target.value })} />}
      <textarea aria-label="Isi follow up" maxLength={10_000} className={cn(isian, "block field-sizing-content w-full resize-none py-2.5 leading-normal lg:text-[15px]")} value={isi.isi} onChange={(e) => setIsi({ ...isi, isi: e.target.value })} />
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild className="self-start">
          <a href={balas?.link ?? tulis} target="_blank" rel="noreferrer" onClick={() => balas && void navigator.clipboard.writeText(isi.isi).then(() => toast.success("Teks tersalin. Tekan Balas di Gmail, lalu tempel."), () => toast.error("Tidak bisa menyalin"))}>
            {balas ? "Salin dan buka percakapan" : "Buka di Gmail"} <ExternalLink />
          </a>
        </Button>
        <p className="min-w-0 flex-1 basis-52 text-[13px] text-muted">{balas ? `Balas ke ${balas.kepada}. Kamu yang menekan Kirim.` : "Belum ada alamat orang yang bisa dibalas. Isi penerimanya, lalu kamu yang menekan Kirim."}</p>
      </div>
    </div>
  );
}

type Masukan = { baris: Lowongan; simpan: Simpan; gmail: StatusGmail; onGmail: (gmail: StatusGmail) => void; onBuka: () => void; ai?: StatusAi; onAi: (ai: StatusAi) => void; onCv: () => void };

/** Email tentang satu lamaran: usul tahap, percakapan, dan follow up. */
export function EmailLamaran({ baris, simpan, gmail, onGmail, onBuka, ai, onAi, onCv }: Masukan) {
  const { id } = baris;
  const menyusul = !!ai?.menyusul.includes(id);
  const { data, error, reload } = useLoad<EmailLowongan>(`/gmail/email/${id}`, gmail.versi * 2 + (menyusul ? 1 : 0));
  const [kata, setKata] = useState<string>();
  const usul = usulanTahap(baris);
  const hari = hariTanpaKabar(baris);
  const gagal = ai?.gagal.find((g) => g.jenis === "susulan" && g.id === id)?.pesan;

  if (!gmail.alamat)
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface py-2 pr-2 pl-4">
        <p className="text-muted">Lihat balasan perusahaan ini di sini</p>
        <Button variant="outline" onClick={onBuka}>Sambungkan Gmail</Button>
      </div>
    );
  if (error) return <Gagal pesan={error} onRetry={reload} />;
  if (!data) return null;

  const tanggapi = async (ubah: boolean) => {
    if (ubah && !(await simpan(id, { tahap: usul!, catatan: baris.lamaran?.catatan ?? "" }))) return;
    await attempt(async () => onGmail(await api<StatusGmail>(`/gmail/email/${id}/tanggapi`)));
  };
  const susul = () => {
    if (!ai?.siap || !ai.cv) return onCv();
    if (!data.susulan || confirm("Tulis ulang? Draf follow up yang sekarang akan diganti.")) void attempt(async () => onAi(await api<StatusAi>(`/ai/susulan/${id}`)));
  };

  return (
    <section aria-label="Email" className="flex flex-col gap-4 rounded-xl border p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[17px] font-bold">Email</h3>
        <Button variant="outline" disabled={!ai || menyusul} onClick={susul}>{menyusul ? "Menulis" : data.susulan ? "Tulis ulang follow up" : "Siapkan follow up"}</Button>
      </div>
      {gmail.pesan && (
        <p role="alert" className="text-danger">
          {gmail.pesan} <button type="button" className="cursor-pointer font-semibold underline" onClick={onBuka}>Buka Email</button>
        </p>
      )}
      {usul && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft py-2 pr-2 pl-4">
          <p className="font-medium">Sepertinya kamu {usul === "interview" ? "diundang interview" : usul === "diterima" ? "mendapat tawaran" : "ditolak"}. Baca emailnya dulu.</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void tanggapi(false)}>Abaikan</Button>
            <Button onClick={() => void tanggapi(true)}>Ubah ke {NAMA_TAHAP[usul]}</Button>
          </div>
        </div>
      )}
      {hari !== null && <p className="font-medium text-accent">Sudah {hari} hari tanpa kabar. Waktunya follow up.</p>}
      {gagal && <p role="alert" className="text-danger">{gagal}</p>}
      {data.susulan && !menyusul && <FollowUp key={data.susulan.versi} id={id} susulan={data.susulan} balas={data.balas} alamat={gmail.alamat} />}

      {data.email.length > 0 && (
        <ul className="-mx-2 flex max-h-96 flex-col overflow-y-auto">
          {data.email.map((e) => (
            <li key={e.id}>
              <a href={e.link} target="_blank" rel="noreferrer" title="Buka di Gmail" className="block rounded-lg px-2 py-2.5 hover:bg-surface">
                <span className="flex justify-between gap-3 text-[13px] text-muted">
                  <span className="min-w-0 truncate">{e.masuk ? e.dari.replace(/\s*<.*>$/, "").replace(/^"|"$/g, "") : "Kamu"}</span>
                  <span className="shrink-0">{waktu(e.waktu)}</span>
                </span>
                <span className="mt-0.5 block truncate text-[15px] font-semibold">{e.perihal || "(tanpa perihal)"}</span>
                <span className="mt-0.5 line-clamp-2 text-muted">{NAMA_JENIS[e.jenis] && <b className="font-semibold text-ink">{NAMA_JENIS[e.jenis]}. </b>}{e.cuplikan}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {kata === undefined ? (
        <p className="text-[13px] text-muted">
          {data.email.length ? "Dicari dengan" : gmail.memeriksa ? "Memeriksa email dengan" : "Belum ada email dengan"} kata "{data.kata}".{" "}
          <button type="button" className="cursor-pointer font-semibold text-accent" onClick={() => setKata(data.kata)}>Ubah</button>
        </p>
      ) : (
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void attempt(async () => (onGmail(await api<StatusGmail>(`/gmail/email/${id}`, { kata }, "PUT")), setKata(undefined))))}>
          <Input autoFocus aria-label="Nama perusahaan di email" maxLength={80} value={kata} onChange={(e) => setKata(e.target.value)} />
          <Button disabled={kata.trim().length < 2}>Cari</Button>
          <Button type="button" variant="outline" onClick={() => setKata(undefined)}>Batal</Button>
        </form>
      )}
    </section>
  );
}
