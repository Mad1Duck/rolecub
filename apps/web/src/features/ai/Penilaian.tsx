import { biaya, DAFTAR_MODEL, type Kecocokan, type Lowongan, MINTA_MAKS, MODEL, NILAI_MAKS, type PilihanModel, SALDO_HABIS, type StatusAi, type Taksiran } from "@rolecub/core";
import { useEffect, useState } from "react";
import { Galat, IsiSaldo } from "@/components";
import { Panel } from "@/components/Panel";
import { api, Button, cn } from "@rolecub/ui";
import { attempt, useKerja } from "@/useLoad";
import { mintaClaude, PilihJalur } from "./Sambungan";

const warna = (skor: number) => (skor >= 80 ? "text-ok" : skor >= 50 ? "text-warn" : "text-muted");

export const Skor = ({ nilai }: { nilai: Kecocokan }) => (
  <span className={cn("font-semibold tabular-nums", nilai.usang ? "text-muted" : warna(nilai.skor))} title={nilai.usang ? "Dinilai dengan CV lama" : undefined}>
    CV {nilai.skor}%{nilai.usang && " (CV lama)"}
  </span>
);

const dolar = (n: number) => (n < 0.01 ? "kurang dari US$0,01" : `US$${n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const ribuan = (n: number) => n.toLocaleString("id-ID");

export const Terpakai = ({ ai }: { ai: StatusAi }) => <>Terpakai bulan ini: {ai.terpakai ? dolar(ai.terpakai) : "US$0"}.</>;

export function PilihModel({ untuk, label, ai, sibuk, onPilih }: { untuk: keyof PilihanModel; label: string; ai: StatusAi; sibuk: boolean; onPilih: (kerja: () => Promise<StatusAi>) => void }) {
  const model = ai.model[untuk];
  return (
    <label className="flex flex-col gap-1.5 font-semibold">
      {label}
      <select className="h-10 rounded-lg border bg-white px-2 text-base font-medium lg:h-9 lg:text-sm" disabled={sibuk} value={model} onChange={(e) => onPilih(() => api<StatusAi>("/ai/model", { [untuk]: e.target.value }, "PUT"))}>
        {DAFTAR_MODEL.map((m) => <option key={m} value={m}>{MODEL[m].nama}, {MODEL[m].ciri}</option>)}
      </select>
      <span className="text-[13px] font-normal text-muted">US${ribuan(MODEL[model].masuk)} per sejuta token masuk, US${ribuan(MODEL[model].keluar)} keluar</span>
    </label>
  );
}

type Cakupan = "gagal" | "disimpan" | "semua";
/** Pilih yang dinilai dan modelnya. Tidak ada yang dikirim ke Claude sebelum tombolnya ditekan. */
function PanelNilai({ ai, belum, onUbah, onTutup }: { ai: StatusAi; belum: Lowongan[]; onUbah: (ai: StatusAi) => void; onTutup: () => void }) {
  const gagal = ai.gagal.filter((g) => g.jenis === "nilai").map((g) => g.id);
  const pilihan: Record<Cakupan, { nama: string; isi: Lowongan[] }> = {
    gagal: { nama: "Yang tadi gagal", isi: belum.filter((b) => gagal.includes(b.id)) },
    disimpan: { nama: "Yang disimpan (berbintang)", isi: belum.filter((b) => b.lamaran?.tahap === "disimpan") },
    semua: { nama: "Semua yang belum dinilai", isi: belum },
  };
  const [cakupan, setCakupan] = useState<Cakupan>(pilihan.gagal.isi.length ? "gagal" : pilihan.disimpan.isi.length ? "disimpan" : "semua");
  const id = pilihan[cakupan].isi.slice(0, NILAI_MAKS).map((b) => b.id);
  const kunci = id.join();
  const [hitungan, setHitungan] = useState<{ kunci: string; isi: Taksiran }>();
  const [ulang, setUlang] = useState(0);
  const { sibuk, galat, jalankan } = useKerja();
  useEffect(() => {
    if (!kunci) return;
    let aktif = true;
    void jalankan(async () => {
      const isi = await api<Taksiran>("/ai/hitung", { lowongan: kunci.split(",") });
      if (aktif) setHitungan({ kunci, isi });
    });
    return () => void (aktif = false);
  }, [kunci, ulang, jalankan]);
  const t = hitungan?.kunci === kunci ? hitungan.isi : undefined;
  const model = ai.model.nilai;
  return (
    <Panel judul="Nilai lowongan" onTutup={onTutup}>
      <Galat pesan={galat} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">Yang dinilai</legend>
        {(Object.keys(pilihan) as Cakupan[]).filter((k) => k !== "gagal" || pilihan.gagal.isi.length).map((k) => (
          <label key={k} className={cn("flex min-h-10 items-center gap-2.5", pilihan[k].isi.length ? "cursor-pointer" : "text-muted")}>
            <input type="radio" name="cakupan" className="size-4 accent-accent" checked={cakupan === k} disabled={!pilihan[k].isi.length} onChange={() => setCakupan(k)} />
            <span className="flex-1">{pilihan[k].nama}</span>
            <span className="tabular-nums text-muted">{ribuan(pilihan[k].isi.length)}</span>
          </label>
        ))}
      </fieldset>
      <PilihModel untuk="nilai" label="Model" ai={ai} sibuk={sibuk} onPilih={(kerja) => void jalankan(async () => onUbah(await kerja()))} />
      <div role="status" className="rounded-xl bg-surface p-4">
        {t ? (
          <>
            <p className="text-lg font-bold">Kira-kira {dolar(biaya(model, { masuk: t.masuk, keluar: t.keluar[model] }))}</p>
            <p className="mt-1 text-[13px] text-muted">{ribuan(t.jumlah)} lowongan, sekitar {ribuan(t.masuk)} token masuk dan {ribuan(t.keluar[model])} token keluar.</p>
          </>
        ) : galat ? (
          <Button variant="outline" onClick={() => setUlang((n) => n + 1)}>Hitung ulang</Button>
        ) : (
          <p className="text-muted">Menghitung</p>
        )}
        {pilihan[cakupan].isi.length > NILAI_MAKS && <p className="mt-1 text-[13px] text-muted">Sekali tekan paling banyak {NILAI_MAKS} lowongan, yang teratas dulu.</p>}
      </div>
      <p className="text-[13px] text-muted">Ini perkiraan; tagihannya mengikuti token yang benar-benar terpakai. <Terpakai ai={ai} /></p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onTutup}>Batal</Button>
        <Button disabled={sibuk || !t?.jumlah} onClick={() => void jalankan(async () => onUbah(await api<StatusAi>("/ai/nilai", { lowongan: id }))).then((ok) => ok && onTutup())}>
          Nilai {t ? ribuan(t.jumlah) : ""} lowongan
        </Button>
      </div>
    </Panel>
  );
}

/** Ajakan di atas daftar: unggah CV, nilai yang belum dinilai, atau kemajuannya. */
export function BarisNilai({ ai, data, onUbah, onCv }: { ai: StatusAi; data: Lowongan[]; onUbah: (ai: StatusAi) => void; onCv: () => void }) {
  const [buka, setBuka] = useState(false);
  const belum = data.filter((b) => !b.kecocokan || b.kecocokan.usang);
  const gagal = ai.gagal.filter((g) => g.jenis === "nilai");
  if (ai.menilai.length && ai.membaca) return <Baris teks="Claude sedang membaca CV" />;
  if (ai.menilai.length) return <Baris teks={`Menilai kecocokan, sisa ${ai.menilai.length}`} />;
  const keduanya = ai.siap && ai.sambungan.aktif;
  const jalur = keduanya && <PilihJalur ai={ai} onPilih={(kerja) => void attempt(async () => onUbah(await kerja()))} />;
  if (ai.cv && ai.sambungan.utama) return <NilaiLewatClaude ai={ai} data={data} belum={belum} jalur={jalur} onUbah={onUbah} />;
  if (!ai.cv || !ai.siap) return <Baris teks="Urutkan lowongan menurut CV" tombol={ai.cv ? "Pasang AI" : "Unggah CV"} onKlik={onCv} />;
  if (!belum.length) return null;
  return (
    <>
      <Baris atas={jalur} onLangganan={keduanya ? undefined : onCv} teks={gagal.length ? `${gagal.length} gagal dinilai. ${gagal[0]!.pesan}` : `${belum.length} belum dinilai`} galat={gagal.length > 0} tombol={gagal.length ? "Coba lagi" : "Nilai"} onKlik={() => setBuka(true)} />
      {buka && <PanelNilai ai={ai} belum={belum} onUbah={onUbah} onTutup={() => setBuka(false)} />}
    </>
  );
}

/** Tombol menilai lewat aplikasi Claude, atau kemajuannya selagi Claude bekerja. */
function NilaiLewatClaude({ ai, data, belum, jalur, onUbah }: { ai: StatusAi; data: Lowongan[]; belum: Lowongan[]; jalur: React.ReactNode; onUbah: (ai: StatusAi) => void }) {
  const { diminta, rutin } = ai.sambungan;
  const minta = (isi: Lowongan[]) => () => void mintaClaude({ jenis: "nilai", lowongan: isi.slice(0, MINTA_MAKS).map((b) => b.id) }, onUbah);
  const bintang = belum.filter((b) => b.lamaran?.tahap === "disimpan");
  const bisaDipilih = data.filter((b) => b.kecocokan && !b.kecocokan.usang && (!b.lamaran || b.lamaran.tahap === "disimpan")).length >= 3;
  const selesai = diminta && diminta.jumlah - diminta.sisa;
  const sembunyikan = <Button variant="outline" className="self-start" onClick={() => void attempt(async () => onUbah(await api<StatusAi>("/ai/sambungan/minta", undefined, "DELETE")))}>Sembunyikan</Button>;
  return (
    <div className="mx-2 mt-3 flex flex-col gap-2.5 rounded-xl bg-surface p-4 lg:mt-4 lg:mr-3 lg:ml-0">
      {rutin ? (
        <>
          <p className="font-semibold">Rutinitas harian</p>
          <p role="status" className="text-muted">{rutin.dinilai || rutin.dibintangi || rutin.draf ? `${rutin.dinilai} dinilai, ${rutin.dibintangi} dibintangi, ${rutin.draf} draf siap` : "Tekan Enter di Claude untuk mulai"}</p>
          {sembunyikan}
        </>
      ) : diminta ? (
        <>
          <p role="status" className="text-muted">{selesai ? `Claude menilai, ${selesai} dari ${diminta.jumlah} selesai` : `Tekan Enter di Claude untuk menilai ${diminta.jumlah} lowongan`}</p>
          <div role="progressbar" aria-label="Kemajuan penilaian" aria-valuemax={diminta.jumlah} aria-valuenow={selesai ?? 0} className="h-1.5 overflow-hidden rounded-full bg-accent-soft">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${((selesai ?? 0) / diminta.jumlah) * 100}%` }} />
          </div>
          {sembunyikan}
        </>
      ) : (
        <>
          {jalur}
          <Button className="self-start" title={`Ambil lowongan, nilai ${MINTA_MAKS} terbaru, beri bintang 3 terbaik, dan siapkan drafnya`} onClick={() => void mintaClaude({ jenis: "rutin" }, onUbah)}>Jalankan rutinitas harian</Button>
          <p role="status" className="text-muted">{belum.length ? `${ribuan(belum.length)} belum dinilai` : "Semua sudah dinilai"}</p>
          <div className="flex flex-wrap gap-2">
            {belum.length > 0 && <Button variant="outline" onClick={minta(belum)}>Nilai {belum.length > MINTA_MAKS ? `${MINTA_MAKS} terbaru` : belum.length}</Button>}
            {bintang.length > 0 && <Button variant="outline" onClick={minta(bintang)}>Nilai {Math.min(bintang.length, MINTA_MAKS)} berbintang</Button>}
            {bisaDipilih && <Button variant="outline" onClick={() => void mintaClaude({ jenis: "pilih" })}>Pilihkan 3 terbaik</Button>}
          </div>
        </>
      )}
    </div>
  );
}

const Baris = ({ atas, teks, tombol, galat, onKlik, onLangganan }: { atas?: React.ReactNode; onLangganan?: () => void; teks: string; tombol?: string; galat?: boolean; onKlik?: () => void }) => (
  <div className="mx-2 mt-3 flex flex-col gap-2.5 rounded-xl bg-surface p-2 pl-4 lg:mt-4 lg:mr-3 lg:ml-0">
    {atas && <div className="pt-2 pr-2">{atas}</div>}
    <div className="flex min-h-9 items-center justify-between gap-3">
      <p role="status" className={galat ? "text-danger" : "text-muted"}>{teks}</p>
      {tombol && <Button variant="outline" onClick={onKlik}>{tombol}</Button>}
    </div>
    {teks.includes(SALDO_HABIS) && (
      <div className="flex flex-wrap gap-2 pb-2">
        <IsiSaldo />
        {onLangganan && <Button variant="outline" onClick={onLangganan}>Pakai langganan Claude</Button>}
      </div>
    )}
  </div>
);

const Daftar = ({ judul, isi }: { judul: string; isi: string[] }) =>
  isi.length > 0 && (
    <div className="min-w-0 flex-1 basis-56">
      <h4 className="text-[13px] font-semibold text-muted">{judul}</h4>
      <ul className="mt-1.5 list-disc space-y-1 pl-4.5 text-[15px] leading-normal marker:text-muted">
        {isi.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </div>
  );

export const RincianNilai = ({ nilai }: { nilai: Kecocokan }) => (
  <section aria-label="Kecocokan dengan CV" className="flex flex-col gap-4">
    <p className="text-[15px] leading-normal">
      <Skor nilai={nilai} /> <span className="ml-1">{nilai.ringkas}</span>
    </p>
    <div className="flex flex-wrap gap-x-8 gap-y-4">
      <Daftar judul="Sesuai dengan CV" isi={nilai.kuat} />
      <Daftar judul="Belum terlihat di CV" isi={nilai.kurang} />
    </div>
  </section>
);
