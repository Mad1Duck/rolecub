import { type Kriteria, type Lowongan, namaSistem, type Pengguna, type StatusAi, type StatusGmail, type StatusLamar, type StatusPembaruan, TARGET_LAMARAN, terkirim } from "@rolecub/core";
import { api, Button, cn, Input } from "@rolecub/ui";
import { Mail, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Gagal } from "./components";
import { Pengambilan } from "./components/Pengambilan";
import { desktop } from "./desktop";
import { BilahFormulir } from "./features/ai/BilahFormulir";
import { PanelCv } from "./features/ai/PanelCv";
import { BarisNilai } from "./features/ai/Penilaian";
import { TombolAkun } from "./features/akun/TombolAkun";
import { PanelGmail } from "./features/gmail/PanelGmail";
import { PanelKriteria } from "./features/kriteria/PanelKriteria";
import { Daftar } from "./features/lowongan/Daftar";
import { Detail } from "./features/lowongan/Detail";
import { useBaru } from "./features/lowongan/useBaru";
import { type Simpan, useLowongan } from "./features/lowongan/useLowongan";
import { useLive } from "./useLive";
import { attempt, useLoad } from "./useLoad";
import { useLebar, usePilihan } from "./usePilihan";

const cocok = (b: Lowongan) => b.hasil.some((h) => h.status === "cocok");
const dilamar = (b: Lowongan) => terkirim(b.lamaran?.tahap);
const dilewati = (b: Lowongan) => b.lamaran?.tahap === "dilewati";

/** Yang disisihkan hanya tampil di saringannya sendiri. */
type Uji = (b: Lowongan, baru: (b: Lowongan) => boolean) => boolean;
const SARINGAN = {
  semua: { nama: "Semua", uji: () => true },
  baru: { nama: "Baru", uji: (b, baru) => baru(b) },
  cocok: { nama: "Cocok", uji: cocok },
  cek: { nama: "Perlu dicek", uji: (b: Lowongan) => b.hasil.length > 0 && !cocok(b) },
  disimpan: { nama: "Disimpan", uji: (b: Lowongan) => b.lamaran?.tahap === "disimpan" },
  dilamar: { nama: "Dilamar", uji: dilamar },
  dilewati: { nama: "Tidak tertarik", uji: dilewati },
} satisfies Record<string, { nama: string; uji: Uji }>;
type Saringan = keyof typeof SARINGAN;

const NAMA_PENCARIAN: Record<string, string> = { uiux: "UI/UX", engineer: "Engineer" };

/** Panel dari bawah untuk layar kecil. `dialog` bawaan browser mengurus fokus, Escape, dan latar yang tidak bisa disentuh. */
function PanelBawah({ children, onTutup }: { children: React.ReactNode; onTutup: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = "");
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Detail lowongan"
      onCancel={(event) => (event.preventDefault(), onTutup())}
      onClick={(event) => event.target === dialog.current && onTutup()}
      className="panel-bawah fixed inset-x-0 top-auto bottom-0 m-0 h-[90dvh] max-h-none w-full max-w-none overflow-y-auto overscroll-contain rounded-t-xl bg-white">
      {children}
    </dialog>
  );
}

/** Formulir yang terbuka di aplikasi desktop. Begitu terkirim, tahapnya diubah ke Dilamar. */
function Formulir({ baris, simpan }: { baris?: Lowongan[]; simpan: Simpan }) {
  const { data: lamar } = useLive<StatusLamar>("/lamar");
  const tercatat = useRef("");
  const catat = useCallback(() => {
    const b = baris?.find((x) => x.id === lamar?.id);
    if (b && !dilamar(b)) void simpan(b.id, { tahap: "dilamar", catatan: b.lamaran?.catatan ?? "" });
  }, [baris, lamar?.id, simpan]);
  useEffect(() => {
    if (lamar?.keadaan !== "terkirim" || tercatat.current === lamar.id) return;
    tercatat.current = lamar.id;
    catat();
  }, [lamar, catat]);
  return lamar && <BilahFormulir lamar={lamar} onTerkirim={catat} />;
}

export default function App({ akun }: { akun?: Pengguna }) {
  const [versi, setVersi] = useState(0);
  const { baris, error, reload, simpan } = useLowongan(versi);
  const { data: atur } = useLoad<{ kriteria: Kriteria | null }>("/kriteria", versi);
  const belumDiatur = atur?.kriteria === null;
  const [bukaKriteria, setBukaKriteria] = useState(false);
  useEffect(() => setBukaKriteria(belumDiatur), [belumDiatur]);
  const [saringan, setSaringan] = useState<Saringan>("semua");
  const [pencarianDipilih, setPencarian] = useState("");
  const [sumberDipilih, setSumber] = useState("");
  const [cari, setCari] = useState("");
  const [urut, setUrut] = useState<"cv" | "baru">("cv");
  const [bukaCv, setBukaCv] = useState(false);
  const { data: ai, setData: setAi } = useLive<StatusAi>(desktop ? "/ai" : null);
  const [bukaEmail, setBukaEmail] = useState(false);
  const { data: gmail, setData: setGmail } = useLive<StatusGmail>(desktop ? "/gmail" : null);
  const { data: pembaruan } = useLive<StatusPembaruan>(desktop ? "/pembaruan" : null);
  const surat = { gmail, onGmail: setGmail, onEmail: () => setBukaEmail(true) };
  const lebar = useLebar();
  const { id, buka, tutup } = usePilihan(lebar);

  const aktif = useMemo(() => baris?.filter((b) => !dilewati(b)), [baris]);
  const baru = useBaru(baris, akun?.id);
  const semuaPencarian = useMemo(() => [...new Set(baris?.flatMap((b) => b.hasil.map((h) => h.pencarian)))].sort(), [baris]);
  // pencariannya bisa sudah dihapus dari kriteria
  const pencarian = semuaPencarian.includes(pencarianDipilih) ? pencarianDipilih : "";
  const jumlahSumber = useMemo(() => {
    const jumlah = new Map<string, number>();
    for (const b of aktif ?? []) jumlah.set(namaSistem(b.sistem), (jumlah.get(namaSistem(b.sistem)) ?? 0) + 1);
    return [...jumlah].sort((a, b) => b[1] - a[1]);
  }, [aktif]);
  const sumber = jumlahSumber.some(([nama]) => nama === sumberDipilih) ? sumberDipilih : "";
  const kata = cari.trim().toLowerCase();
  // angka di saringan mengikuti pencarian dan kata yang dipilih
  const dasar = (baris ?? []).filter((b) => (!pencarian || b.hasil.some((h) => h.pencarian === pencarian)) && (!sumber || namaSistem(b.sistem) === sumber) && (!kata || `${b.judul} ${b.perusahaan} ${b.lokasi}`.toLowerCase().includes(kata)));
  const adaNilai = !!baris?.some((b) => b.kecocokan);
  const skor = (b: Lowongan) => (urut === "cv" ? (b.kecocokan?.skor ?? -1) : 0);
  // sort stabil: yang skornya sama tetap terbaru dulu
  const lolos = (kunci: Saringan) => dasar.filter((b) => (kunci === "dilewati" || !dilewati(b)) && (SARINGAN[kunci].uji as Uji)(b, baru));
  const tampil = lolos(saringan).sort((a, b) => skor(b) - skor(a));

  const dibuka = baris?.find((b) => b.id === id);
  // di layar lebar kolom kanan tidak dibiarkan kosong
  const terpilih = dibuka ?? (lebar ? tampil[0] : undefined);
  // halaman ikut detailnya bergulir, jadi lowongan lain dibaca dari atas
  const idTampil = lebar ? terpilih?.id : undefined;
  useEffect(() => {
    if (idTampil) window.scrollTo(0, 0);
  }, [idTampil]);
  /** Sisihkan, atau kembalikan yang sudah disisihkan. Yang sedang dibuka diganti dengan berikutnya di daftar. */
  const sisihkan = (b: Lowongan) => {
    const { lamaran } = b;
    const catatan = lamaran?.catatan ?? "";
    const kembalikan = dilewati(b);
    void simpan(b.id, kembalikan ? (catatan ? { tahap: "disimpan", catatan } : null) : { tahap: "dilewati", catatan });
    if (!kembalikan) toast("Disisihkan", { description: b.judul, position: "bottom-center", duration: 6000, actionButtonStyle: { background: "var(--color-accent)" }, action: { label: "Urungkan", onClick: () => void simpan(b.id, lamaran && { tahap: lamaran.tahap, catatan }) } });
    if (dibuka?.id !== b.id) return;
    const i = tampil.findIndex((x) => x.id === b.id);
    const lanjut = lebar && (tampil[i + 1] ?? tampil[i - 1]);
    if (lanjut) buka(lanjut.id);
    else tutup();
  };
  const segarkan = useCallback(() => setVersi((n) => n + 1), []);
  // satu penilaian selesai, CV berganti, atau ada email baru: daftarnya diambil lagi
  const tandaNilai = ai && gmail && `${ai.menilai.length} ${ai.cv?.diunggah} ${ai.sambungan.berubah} ${gmail.versi}`;
  const tandaLama = useRef<string>(undefined);
  useEffect(() => {
    if (tandaNilai && tandaLama.current && tandaLama.current !== tandaNilai) segarkan();
    tandaLama.current = tandaNilai;
  }, [tandaNilai, segarkan]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col lg:px-6">
      <header className="z-10 flex flex-wrap items-center gap-x-2 gap-y-1 bg-white px-5 pt-3 lg:sticky lg:top-0 lg:h-14 lg:gap-x-3 lg:px-0 lg:pt-0">
        <h1 className="mr-auto flex items-center gap-2 text-lg font-bold lg:mr-0">
          <img src="/logo.svg" alt="" className="size-8" />
          Rolecub
        </h1>
        {baris && (
          <span className="text-[13px] whitespace-nowrap text-muted max-sm:hidden lg:max-xl:hidden">
            {baris.filter(dilamar).length}/{TARGET_LAMARAN} dilamar
          </span>
        )}
        <Pengambilan onHasil={segarkan} />
        <Button variant="outline" className="max-lg:px-2.5" disabled={!atur} onClick={() => setBukaKriteria(true)}>
          <SlidersHorizontal /> <span className="max-sm:sr-only">Kriteria</span>
        </Button>
        {desktop && (
          <Button variant="outline" className="max-lg:px-2.5" disabled={!ai} onClick={() => setBukaCv(true)}>
            CV
          </Button>
        )}
        {desktop && (
          <Button variant="outline" className="max-lg:px-2.5" disabled={!gmail} onClick={() => setBukaEmail(true)}>
            <Mail className={gmail?.pesan ? "text-danger" : ""} /> <span className="max-sm:sr-only">Email</span>
          </Button>
        )}
        <TombolAkun akun={akun} />
      </header>

      {pembaruan?.siap && (
        <div role="status" className="mx-5 mt-3 flex min-h-13 items-center justify-between gap-3 rounded-xl bg-accent-soft py-2 pr-2 pl-4 lg:mx-0 lg:mt-1 lg:mb-2">
          <p>Versi {pembaruan.siap} siap dipasang.</p>
          <Button variant="outline" onClick={() => void attempt(() => api("/pembaruan"))}>Mulai ulang</Button>
        </div>
      )}
      {ai?.sambungan.usulan && (
        <div role="status" className="mx-5 mt-3 flex min-h-13 items-center justify-between gap-3 rounded-xl bg-accent-soft py-2 pr-2 pl-4 lg:mx-0 lg:mt-1 lg:mb-2">
          <p>Claude mengusulkan perubahan kriteria.</p>
          <Button variant="outline" disabled={!atur} onClick={() => setBukaKriteria(true)}>Periksa</Button>
        </div>
      )}
      <div className="z-10 flex flex-col gap-2 border-b bg-white px-5 py-3 lg:sticky lg:top-14 lg:h-14 lg:flex-row lg:items-center lg:gap-10 lg:px-0 lg:py-0">
        <div className="flex gap-2 lg:w-88 lg:shrink-0 lg:pr-3">
          <Input type="search" className="flex-1" maxLength={100} aria-label="Cari judul, perusahaan, atau lokasi" placeholder="Cari" value={cari} onChange={(e) => setCari(e.target.value)} />
          <select aria-label="Pencarian" className="h-10 rounded-lg border bg-white px-2 text-base font-medium lg:h-9 lg:text-sm" value={pencarian} onChange={(e) => setPencarian(e.target.value)}>
            <option value="">Semua posisi</option>
            {semuaPencarian.map((p) => (
              <option key={p} value={p}>
                {NAMA_PENCARIAN[p] ?? p}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 items-center gap-2 lg:flex-1">
        <div role="group" aria-label="Saringan" className="-ml-5 flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] py-0.5 pl-5 lg:ml-0 lg:pl-0.5">
          {(Object.keys(SARINGAN) as Saringan[]).filter((k) => k !== "dilewati" || k === saringan || baris?.some(dilewati)).map((kunci) => (
            <button
              key={kunci}
              type="button"
              aria-pressed={saringan === kunci}
              onClick={() => setSaringan(kunci)}
              className={cn("h-10 shrink-0 cursor-pointer rounded-lg px-3 font-semibold whitespace-nowrap lg:h-9", saringan === kunci ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface hover:text-ink")}>
              {SARINGAN[kunci].nama} <span className="tabular-nums">{lolos(kunci).length}</span>
            </button>
          ))}
        </div>
        </div>
      </div>

      <main className="flex flex-1 items-start">
        <section aria-label="Daftar lowongan" className={cn("w-full", terpilih && "lg:sticky lg:top-28 lg:h-[calc(100dvh-7rem)] lg:w-88 lg:shrink-0 lg:overflow-y-auto lg:border-r")}>
          {ai && !!aktif?.length && <BarisNilai ai={ai} data={aktif} onUbah={setAi} onCv={() => setBukaCv(true)} />}
          {(jumlahSumber.length > 1 || adaNilai) && (
            <div className="flex gap-2 px-2 pt-3 lg:pt-4 lg:pr-3 lg:pl-0">
        {jumlahSumber.length > 1 && (
          <select aria-label="Sumber lowongan" className="h-10 min-w-0 flex-1 rounded-lg border bg-white px-2 text-base font-medium lg:h-9 lg:text-sm" value={sumber} onChange={(e) => setSumber(e.target.value)}>
            <option value="">Semua sumber</option>
            {jumlahSumber.map(([nama, jumlah]) => (
              <option key={nama} value={nama}>
                {nama} ({jumlah})
              </option>
            ))}
          </select>
        )}
        {adaNilai && (
          <select aria-label="Urutan" className="h-10 min-w-0 flex-1 rounded-lg border bg-white px-2 text-base font-medium lg:h-9 lg:text-sm" value={urut} onChange={(e) => setUrut(e.target.value as typeof urut)}>
            <option value="cv">Skor CV</option>
            <option value="baru">Terbaru</option>
          </select>
        )}
            </div>
          )}
          {error && !baris ? (
            <Gagal pesan={error} onRetry={reload} />
          ) : !baris ? (
            <p className="p-6 text-muted">Memuat</p>
          ) : tampil.length ? (
            <Daftar data={tampil} dipilih={terpilih?.id} onBuka={buka} simpan={simpan} onSisihkan={sisihkan} baru={baru} />
          ) : (
            <div className="flex flex-col items-center gap-4 px-6 py-16 text-center text-muted">
              <img src="/maskot.svg" alt="" className="w-24" />
              {belumDiatur ? "Isi dulu pekerjaan yang kamu cari." : baris.length ? "Tidak ada lowongan di saringan ini." : desktop ? "Belum ada lowongan. Yang ditemukan muncul di sini selama pengambilan berjalan." : "Belum ada lowongan yang cocok. Tambah judul atau wilayah di Kriteria."}
              {belumDiatur && <Button onClick={() => setBukaKriteria(true)}>Isi kriteria</Button>}
            </div>
          )}
        </section>
        {terpilih && lebar && (
          <section aria-label="Detail lowongan" key={terpilih.id} className="min-w-0 flex-1"
            onWheel={() => dibuka || buka(terpilih.id)}
            // yang sedang dibaca atau diisi tidak berganti sendiri saat ada lowongan baru
            onFocusCapture={() => dibuka || buka(terpilih.id)}
            onPointerDown={() => dibuka || buka(terpilih.id)}>
            <Detail baris={terpilih} simpan={simpan} onSisihkan={sisihkan} ai={ai} onAi={setAi} onCv={() => setBukaCv(true)} {...surat} />
          </section>
        )}
      </main>
      {dibuka && !lebar && (
        <PanelBawah key={dibuka.id} onTutup={tutup}>
          <Detail baris={dibuka} simpan={simpan} onSisihkan={sisihkan} ai={ai} onAi={setAi} onCv={() => setBukaCv(true)} {...surat} onTutup={tutup} />
        </PanelBawah>
      )}
      {desktop && <Formulir baris={baris} simpan={simpan} />}
      {bukaKriteria && atur && <PanelKriteria kriteria={atur.kriteria} ai={ai} onAi={setAi} onCv={() => setBukaCv(true)} onTersimpan={segarkan} onTutup={() => setBukaKriteria(false)} />}
      {bukaEmail && gmail && <PanelGmail gmail={gmail} onUbah={setGmail} onTutup={() => setBukaEmail(false)} />}
      {bukaCv && ai && <PanelCv ai={ai} onUbah={setAi} onTutup={() => setBukaCv(false)} />}
    </div>
  );
}
