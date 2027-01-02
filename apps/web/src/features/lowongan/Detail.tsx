import { bursaDari, type DetailLowongan, type Lowongan, NAMA_TAHAP, namaSistem, type StatusAi, type StatusGmail, TAHAP, type Tahap, terkirim } from "@rolecub/core";
import { api, Button, cn, isian } from "@rolecub/ui";
import { ExternalLink, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Gagal, Galat, Status, tanggal, umur } from "@/components";
import { desktop } from "@/desktop";
import { attempt, useLoad } from "@/useLoad";
import { BahanLamaran } from "../ai/BahanLamaran";
import { RincianNilai } from "../ai/Penilaian";
import { mintaClaude } from "../ai/Sambungan";
import { EmailLamaran } from "../gmail/EmailLamaran";
import { Isi } from "./Isi";
import type { Simpan } from "./useLowongan";

/** Jeda mengetik sebelum catatan disimpan. */
const JEDA_MS = 800;

function Catatan({ baris, simpan }: { baris: Lowongan; simpan: Simpan }) {
  const [teks, setTeks] = useState(baris.lamaran?.catatan ?? "");
  const [keadaan, setKeadaan] = useState<"" | "Menyimpan" | "Tersimpan" | "Gagal disimpan">("");
  const terbaru = useRef({ teks, baris, simpan });
  terbaru.current = { teks, baris, simpan };
  const dikirim = useRef(teks);
  const tersimpan = useRef(teks);

  const kirim = useCallback(async () => {
    const { teks, baris, simpan } = terbaru.current;
    if (teks === dikirim.current) return;
    dikirim.current = teks;
    setKeadaan("Menyimpan");
    // menulis catatan otomatis menyimpan lowongannya
    const berhasil = await simpan(baris.id, { tahap: baris.lamaran?.tahap ?? "disimpan", catatan: teks });
    if (berhasil) tersimpan.current = teks;
    else dikirim.current = tersimpan.current; // dicoba lagi pada ketikan atau keluar kolom berikutnya
    setKeadaan(berhasil ? "Tersimpan" : "Gagal disimpan");
  }, []);

  // lamarannya dihapus: catatan ikut kosong. Ketikan yang belum tersimpan dibiarkan.
  const dilacak = !!baris.lamaran;
  useEffect(() => {
    if (dilacak || terbaru.current.teks !== tersimpan.current) return;
    setTeks("");
    setKeadaan("");
    // juga di sini: kolom bisa kehilangan fokus sebelum render berikutnya, lalu menyimpan ulang teks lama
    terbaru.current.teks = dikirim.current = tersimpan.current = "";
  }, [dilacak]);
  useEffect(() => {
    const timer = setTimeout(kirim, JEDA_MS);
    return () => clearTimeout(timer);
  }, [teks, kirim]);
  // pindah lowongan, menutup panel, atau menutup halaman tidak menghilangkan ketikan terakhir
  useEffect(() => {
    const sembunyi = () => document.visibilityState === "hidden" && void kirim();
    document.addEventListener("visibilitychange", sembunyi);
    return () => {
      document.removeEventListener("visibilitychange", sembunyi);
      void kirim();
    };
  }, [kirim]);

  return (
    <label className="block">
      <span className="flex justify-between text-[13px] font-semibold">
        Catatan{" "}
        <span role="status" className="font-normal text-muted">{keadaan}</span>
      </span>
      <textarea className={cn(isian, "mt-1.5 block field-sizing-content min-h-11 w-full resize-none py-2.5 leading-normal lg:text-[15px]")} rows={1} maxLength={5000} placeholder="Tersimpan otomatis" value={teks} onChange={(e) => setTeks(e.target.value)} onBlur={() => void kirim()} />
    </label>
  );
}

/** Meminta Claude menyusun bahan lamaran, dan kabar kegagalannya. */
function useDraf(id: string, ai: StatusAi | undefined, onAi: (ai: StatusAi) => void, onCv: () => void) {
  const menyusun = !!ai?.menyusun.includes(id);
  const susun = () => {
    const lewatClaude = ai?.sambungan.utama;
    if (!ai?.cv || !(ai.siap || lewatClaude)) return onCv();
    void attempt(async () => {
      const { draf } = await api<{ draf: unknown }>(`/ai/draf/${id}`, undefined, "GET");
      if (draf && !confirm("Susun ulang? Bahan lamaran yang sekarang, termasuk suntinganmu, akan diganti.")) return;
      if (lewatClaude) await mintaClaude({ jenis: "lamar", id });
      else onAi(await api<StatusAi>(`/ai/draf/${id}`));
    });
  };
  return { menyusun, susun, gagal: ai?.gagal.find((g) => g.jenis === "draf" && g.id === id)?.pesan };
}

type Masukan = { baris: Lowongan; simpan: Simpan; onSisihkan: (baris: Lowongan) => void; ai?: StatusAi; onAi: (ai: StatusAi) => void; onCv: () => void; gmail?: StatusGmail; onGmail: (gmail: StatusGmail) => void; onEmail: () => void; onTutup?: () => void };

export function Detail({ baris, simpan, onSisihkan, ai, onAi, onCv, gmail, onGmail, onEmail, onTutup }: Masukan) {
  const draf = useDraf(baris.id, ai, onAi, onCv);
  const { data, error, reload } = useLoad<DetailLowongan>(`/lowongan/${baris.id}`);
  const { lamaran } = baris;
  // yang tidak dicantumkan perusahaan tidak perlu makan tempat
  const fakta = [
    ["Lokasi", baris.lokasi],
    ["Bentuk kerja", baris.bentuk],
    ["Diposting", `${tanggal(baris.posting)}, ${umur(baris.posting)}`],
    ["Tenggat", baris.tenggat && tanggal(baris.tenggat)],
    ["Sumber", namaSistem(baris.sistem)],
  ].filter(([, nilai]) => nilai);
  const bursa = bursaDari(baris.sistem);
  const perluDicek = baris.hasil.length > 0 && !baris.hasil.some((h) => h.status === "cocok");

  const ubahTahap = (tahap: Tahap | "") => {
    if (tahap) void simpan(baris.id, { tahap, catatan: lamaran?.catatan ?? "" });
    else if ((!terkirim(lamaran?.tahap) && !lamaran?.catatan) || confirm("Berhenti melacak lowongan ini? Tahap dan catatannya terhapus.")) void simpan(baris.id, null);
  };

  return (
    <article className="flex max-w-3xl flex-col gap-6 p-5 lg:py-6 lg:pr-0 lg:pl-10">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-accent first-letter:uppercase">{baris.perusahaan}</p>
          <h2 className="mt-1 text-[22px] leading-snug font-bold text-pretty lg:text-[26px]">{baris.judul}</h2>
        </div>
        {onTutup && (
          <button type="button" aria-label="Tutup" onClick={onTutup} className="-mt-1 -mr-1 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface">
            <X className="size-5" />
          </button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {desktop && (
          <Button title="Buka formulirnya di sini: kolom terisi dan CV terpasang, lalu kamu yang mengirim." onClick={() => void attempt(() => api(`/lamar/${baris.id}`))}>
            Lamar
          </Button>
        )}
        <Button asChild variant={desktop ? "outline" : "default"}>
          <a href={baris.link} target="_blank" rel="noopener">
            Buka lowongan <ExternalLink />
          </a>
        </Button>
        {desktop && (
          <Button variant="outline" disabled={!ai || draf.menyusun} onClick={draf.susun}>
            {draf.menyusun ? "Menyusun" : "Siapkan lamaran"}
          </Button>
        )}
        <select aria-label="Tahap lamaran" className={cn(isian, "h-10 lg:h-9")} value={lamaran?.tahap ?? ""} onChange={(e) => ubahTahap(e.target.value as Tahap | "")}>
          <option value="">Belum disimpan</option>
          {TAHAP.filter((t) => t !== "dilewati" || lamaran?.tahap === t).map((t) => (
            <option key={t} value={t}>
              {NAMA_TAHAP[t]}
            </option>
          ))}
        </select>
        {!terkirim(lamaran?.tahap) && (
          <Button variant="outline" onClick={() => onSisihkan(baris)}>{lamaran?.tahap === "dilewati" ? "Kembalikan" : "Tidak tertarik"}</Button>
        )}
        {lamaran?.dilamarPada && <span className="text-muted">sejak {tanggal(lamaran.dilamarPada)}</span>}
      </div>

      <div className="flex flex-col gap-4 rounded-xl bg-surface p-5">
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {fakta.map(([nama, nilai]) => (
            <div key={nama} className="min-w-0">
              <dt className="text-[13px] text-muted">{nama}</dt>
              <dd className="mt-0.5 text-[15px] font-semibold break-words">
                {nama === "Sumber" && bursa ? <a className="text-accent underline" href={bursa.alamat} target="_blank" rel="noopener">{nilai}</a> : nilai}
              </dd>
            </div>
          ))}
        </dl>
        <p className="flex flex-wrap items-center gap-2">
          <Status baris={baris} />
          {perluDicek && "Wilayahnya tidak disebut. Baca syarat lokasinya sebelum melamar."}
        </p>
      </div>

      <Galat pesan={draf.gagal} />
      {baris.kecocokan && <RincianNilai nilai={baris.kecocokan} />}
      {/* dilepas selagi disusun ulang: suntingan terakhir tersimpan dulu, lalu yang baru dimuat */}
      {desktop && !draf.menyusun && <BahanLamaran key={ai?.sambungan.draf[baris.id]} id={baris.id} ubahSurat={!!ai?.sambungan.aktif} />}

      {gmail && terkirim(lamaran?.tahap) && <EmailLamaran baris={baris} simpan={simpan} gmail={gmail} onGmail={onGmail} onBuka={onEmail} ai={ai} onAi={onAi} onCv={onCv} />}

      <Catatan baris={baris} simpan={simpan} />

      {error ? <Gagal pesan={error} onRetry={reload} /> : data?.isi ? <Isi teks={data.isi} /> : <p className="text-muted">{data ? "Isi lowongan tidak tersimpan." : "Memuat isi lowongan"}</p>}
    </article>
  );
}
