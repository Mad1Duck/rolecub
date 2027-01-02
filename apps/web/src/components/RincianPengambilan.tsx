import { bursaDari, halamanKarier, namaSistem, type StatusRadar, type SumberDiambil } from "@rolecub/core";
import { cn } from "@rolecub/ui";
import { Panel } from "./Panel";

const angka = (n: number) => n.toLocaleString("id-ID");
const KEADAAN = { menunggu: "Menunggu", jalan: "Sedang dibaca", selesai: "Selesai", gagal: "Gagal" };

/** Lever punya dua server, tetapi bagi pengguna satu sumber. */
function gabung(sumber: SumberDiambil[]) {
  const unik = new Map<string, SumberDiambil>();
  for (const s of sumber) {
    const nama = namaSistem(s.sistem);
    const ada = unik.get(nama);
    unik.set(nama, ada ? { ...ada, keadaan: ada.keadaan === "menunggu" ? s.keadaan : ada.keadaan, lowongan: ada.lowongan + s.lowongan, perusahaan: (ada.perusahaan ?? 0) + (s.perusahaan ?? 0) } : s);
  }
  return [...unik];
}

/** Apa saja yang diambil, sampai mana, dan dari mana. Ikut berubah selama panelnya terbuka. */
export function RincianPengambilan({ status, ringkas, macet, onTutup }: { status: StatusRadar; ringkas: string; macet: boolean; onTutup: () => void }) {
  const { sumber, perusahaan, terbaru } = status.rincian ?? { sumber: [], perusahaan: { selesai: 0, total: 0 }, terbaru: [] };
  const berjalan = status.berjalan && !macet;
  const keadaan = (s: SumberDiambil) => (s.keadaan !== "jalan" || berjalan ? KEADAAN[s.keadaan] : status.berjalan || status.gagal ? "Terhenti" : KEADAAN.selesai);
  return (
    <Panel judul="Pengambilan lowongan" onTutup={onTutup}>
      <p className={macet || status.gagal ? "text-danger" : "text-muted"}>{ringkas}</p>
      {status.rincian ? (
        <>
          <div>
            <p className="flex justify-between font-semibold">
              <span>Halaman karier perusahaan</span>
              <span className="tabular-nums">{angka(perusahaan.selesai)} dari {angka(perusahaan.total)}</span>
            </p>
            <progress aria-label="Perusahaan yang sudah diambil" className="kemajuan mt-2 block h-2 w-full" value={perusahaan.selesai} max={perusahaan.total || 1} />
          </div>
          <section aria-label="Sumber">
            <h3 className="font-semibold">Sumber</h3>
            <ul className="mt-1">
              {gabung(sumber).map(([nama, s]) => {
                const alamat = bursaDari(s.sistem)?.alamat;
                return (
                  <li key={nama} className="flex items-baseline justify-between gap-3 border-t py-2 first:border-t-0">
                    <span className="min-w-0">
                      {alamat ? <a className="font-medium text-accent underline" href={alamat} target="_blank" rel="noopener">{nama}</a> : <span className="font-medium">{nama}</span>}
                      <span className="block text-[13px] text-muted tabular-nums">
                        {s.perusahaan !== undefined && `${angka(s.perusahaan)} perusahaan · `}{angka(s.lowongan)} lowongan dibaca
                      </span>
                    </span>
                    <span className={cn("shrink-0 text-[13px]", s.keadaan === "gagal" ? "text-danger" : s.keadaan === "jalan" && berjalan ? "font-semibold text-accent" : "text-muted")}>{keadaan(s)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
          {!!terbaru.length && (
            <section aria-label="Halaman yang terakhir dibaca">
              <h3 className="font-semibold">Halaman yang terakhir dibaca</h3>
              <ul className="mt-1">
                {terbaru.map((t) => (
                  <li key={`${t.sistem}/${t.papan}`} className="flex justify-between gap-3 py-1">
                    <a className="min-w-0 truncate text-accent underline" href={halamanKarier(t.sistem, t.papan)} target="_blank" rel="noopener">{halamanKarier(t.sistem, t.papan)?.replace(/^https:\/\//, "") ?? t.papan}</a>
                    <span className="shrink-0 text-[13px] text-muted tabular-nums">{angka(t.lowongan)} lowongan</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-[13px] text-muted">Angka di atas semua yang dibaca. Yang masuk daftarmu hanya yang remote dan sesuai kriteria.</p>
        </>
      ) : (
        <p>Rinciannya muncul sebentar lagi.</p>
      )}
    </Panel>
  );
}
