import { CV_MAKS_MB, FAKTA_MAKS, type StatusAi, TEKS_CV_MAKS } from "@rolecub/core";
import { api, Button, cn, Input, isian } from "@rolecub/ui";
import { FileText, KeyRound } from "lucide-react";
import { useRef, useState } from "react";
import { Galat } from "@/components";
import { Panel } from "@/components/Panel";
import { useKerja } from "@/useLoad";
import { PilihModel, Terpakai } from "./Penilaian";
import { Sambungan } from "./Sambungan";

const base64 = (berkas: File) =>
  new Promise<string>((selesai, gagal) => {
    const pembaca = new FileReader();
    pembaca.onload = () => selesai(String(pembaca.result).split(",")[1] ?? "");
    pembaca.onerror = () => gagal(new Error("Berkas tidak bisa dibaca"));
    pembaca.readAsDataURL(berkas);
  });

/** Pasang API key di aplikasi desktop. Key-nya tidak pernah dikirim balik ke halaman ini. */
function Kunci({ ai, sibuk, jalankan }: { ai: StatusAi; sibuk: boolean; jalankan: (kerja: () => Promise<StatusAi>, pesan?: string) => Promise<boolean> }) {
  const [kunci, setKunci] = useState("");
  if (ai.kunci)
    return (
      <div className="flex items-center gap-3 rounded-xl bg-surface p-4">
        <KeyRound className="size-5 shrink-0 text-accent" />
        <p className="min-w-0 flex-1 truncate font-medium">API key Claude <span className="font-normal text-muted">{ai.kunci}</span></p>
        <Button variant="outline" disabled={sibuk} onClick={() => confirm("Hapus API key dari aplikasi ini?") && void jalankan(() => api<StatusAi>("/ai/kunci", undefined, "DELETE"))}>
          Hapus
        </Button>
      </div>
    );
  return (
    <form className="flex flex-col gap-2 rounded-xl bg-surface p-4" onSubmit={(e) => (e.preventDefault(), void jalankan(() => api<StatusAi>("/ai/kunci", { kunci: kunci.trim() }, "PUT"), "API key terpasang").then((ok) => ok && setKunci("")))}>
      <label htmlFor="kunci" className="font-semibold">Atau pakai API key Claude</label>
      <div className="flex gap-2">
        <Input id="kunci" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={kunci} onChange={(e) => setKunci(e.target.value)} />
        <Button disabled={sibuk || !kunci.trim()}>{sibuk ? "Memeriksa" : "Pasang"}</Button>
      </div>
      <p className="text-[13px] text-muted">
        Buat di <a className="text-accent underline" href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>. Disimpan terenkripsi dengan akun Windows ini. Biayanya dari saldo API, terpisah dari langganan bulanan Claude.
      </p>
    </form>
  );
}

/** Unggah CV dan info tambahan yang dipakai Claude. */
export function PanelCv({ ai, onUbah, onTutup }: { ai: StatusAi; onUbah: (ai: StatusAi) => void; onTutup: () => void }) {
  const pilih = useRef<HTMLInputElement>(null);
  const [fakta, setFakta] = useState(ai.cv?.fakta ?? "");
  // selama belum disunting, mengikuti yang dibaca Claude
  const [sunting, setSunting] = useState<string>();
  const teks = sunting ?? ai.cv?.teks ?? "";
  const gagalBaca = ai.gagal.find((g) => g.jenis === "cv")?.pesan;
  const { sibuk, galat, jalankan: kerjakan } = useKerja();

  const jalankan = (kerja: () => Promise<StatusAi>, pesan?: string) => kerjakan(async () => onUbah(await kerja()), pesan);
  const unggah = (berkas?: File) => {
    if (!berkas) return;
    void jalankan(async () => {
      if (berkas.size > CV_MAKS_MB * 1024 * 1024) throw new Error(`CV paling besar ${CV_MAKS_MB} MB`);
      return api<StatusAi>("/ai/cv", { nama: berkas.name, berkas: await base64(berkas) }, "PUT");
    }, "CV tersimpan").then((ok) => ok && setSunting(undefined));
  };
  const berubah = fakta.trim() !== (ai.cv?.fakta ?? "") || (!!sunting?.trim() && sunting.trim() !== ai.cv?.teks);
  const tutup = () => (!berubah || !ai.cv || confirm("Perubahan belum disimpan. Tutup saja?")) && onTutup();

  return (
    <Panel judul="CV" onTutup={tutup}>
        <Galat pesan={galat} />
        <Sambungan ai={ai} sibuk={sibuk} jalankan={jalankan} />
        <Kunci ai={ai} sibuk={sibuk} jalankan={jalankan} />
        {ai.siap && (
          <div className="flex flex-col gap-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <PilihModel untuk="nilai" label="Model untuk menilai" ai={ai} sibuk={sibuk} onPilih={(kerja) => void jalankan(kerja)} />
              <PilihModel untuk="tulis" label="Model untuk menulis" ai={ai} sibuk={sibuk} onPilih={(kerja) => void jalankan(kerja)} />
            </div>
            <p className="text-[13px] text-muted">Model untuk menulis juga dipakai membaca CV dan mengisi kriteria. <Terpakai ai={ai} /></p>
          </div>
        )}

        <div className="flex items-center gap-3 rounded-xl bg-surface p-4">
          <FileText className="size-5 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 truncate font-medium">{ai.cv?.nama ?? `PDF, paling besar ${CV_MAKS_MB} MB`}</p>
          <input ref={pilih} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="Berkas CV" onChange={(e) => (unggah(e.target.files?.[0]), (e.target.value = ""))} />
          <Button variant={ai.cv ? "outline" : "default"} disabled={sibuk} onClick={() => pilih.current!.click()}>
            {ai.cv ? "Ganti" : "Unggah CV"}
          </Button>
        </div>

        {ai.cv && (
          <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), void jalankan(() => api<StatusAi>("/ai/fakta", { fakta, teks: sunting?.trim() || undefined }, "PUT"), "Tersimpan").then((ok) => ok && onTutup()))}>
            <label htmlFor="fakta" className="font-semibold">Info yang tidak ada di CV</label>
            <textarea id="fakta" rows={5} maxLength={FAKTA_MAKS} className={cn(isian, "resize-y py-2.5 leading-normal lg:text-[15px]")} placeholder={"Bisa mulai: 1 bulan setelah diterima\nGaji yang diharapkan: …\nIzin kerja: hanya Indonesia"} value={fakta} onChange={(e) => setFakta(e.target.value)} />
            {ai.membaca && <p role="status" className="text-muted">Claude sedang membaca CV</p>}
            <Galat pesan={gagalBaca && `CV belum terbaca. ${gagalBaca} Dicoba lagi saat kamu menilai lowongan.`} />
            {ai.cv.teks && (
              <details className="mt-1">
                <summary className="cursor-pointer font-semibold">Yang dibaca Claude dari CV</summary>
                <p className="my-1.5 text-[13px] text-muted">Teks ini, bukan PDF-nya, yang dikirim saat menilai dan menulis lamaran. Betulkan kalau ada yang salah.</p>
                <textarea aria-label="Isi CV" rows={12} maxLength={TEKS_CV_MAKS} className={cn(isian, "w-full resize-y py-2.5 leading-normal")} value={teks} onChange={(e) => setSunting(e.target.value)} />
              </details>
            )}
            <div className="mt-2 flex justify-between gap-2">
              <button type="button" disabled={sibuk} className="cursor-pointer rounded-lg px-1 font-medium text-danger" onClick={() => confirm("Hapus CV dan info tambahannya?") && void jalankan(() => api<StatusAi>("/ai/cv", undefined, "DELETE")).then((ok) => ok && setFakta(""))}>
                Hapus CV
              </button>
              <Button disabled={sibuk || !berubah}>Simpan</Button>
            </div>
          </form>
        )}
        <p className="text-[13px] text-muted">CV disimpan di laptop ini. Dengan API key, PDF-nya dikirim ke Claude sekali untuk dibaca; sesudah itu hanya teksnya.</p>
    </Panel>
  );
}
