import { BENTUK, type Bentuk, type Kriteria, type Pencarian, UMUR_MAKS } from "@rolecub/core";
import { api, Button, cn, Input, isian } from "@rolecub/ui";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { Galat } from "@/components";
import { Panel } from "@/components/Panel";
import { useKerja } from "@/useLoad";

const NAMA_BENTUK: Record<Bentuk, string> = { "full-time": "Full-time", "part-time": "Part-time", kontrak: "Kontrak", magang: "Magang" };
const WILAYAH = "indonesia, apac, asia, asia pacific, global, globally, worldwide, anywhere";
const PENCARIAN_MAKS = 10;

/** Daftar disunting sebagai teks yang dipisah koma. */
type Isian = { kunci: number; nama: string; judul: string; hindari: string; bentuk: Bentuk[]; wilayah: string; umur: string };
const gabung = (daftar: string[]) => daftar.join(", ");
const pisah = (teks: string) => [...new Set(teks.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];

let nomor = 0;
const keIsian = (p?: Pencarian): Isian =>
  p
    ? { kunci: nomor++, nama: p.nama, judul: gabung(p.judul), hindari: gabung(p.judul_dikecualikan), bentuk: p.bentuk, wilayah: gabung(p.menerima), umur: String(p.umur_maksimal_hari) }
    : { kunci: nomor++, nama: "", judul: "", hindari: "", bentuk: ["full-time"], wilayah: WILAYAH, umur: "30" };
const dariIsian = (i: Isian): Pencarian => ({ nama: i.nama.trim(), judul: pisah(i.judul), judul_dikecualikan: pisah(i.hindari), bentuk: i.bentuk, menerima: pisah(i.wilayah), umur_maksimal_hari: Number(i.umur) });

function Kolom({ label, bantuan, ...props }: { label: string; bantuan?: string } & React.ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      <textarea id={id} rows={1} aria-describedby={bantuan && `${id}-b`} className={cn(isian, "mt-1.5 block field-sizing-content min-h-11 w-full resize-none py-2.5 leading-normal")} {...props} />
      {bantuan && <p id={`${id}-b`} className="mt-1 text-[13px] text-muted">{bantuan}</p>}
    </div>
  );
}

function Satu({ isi, onUbah, onHapus }: { isi: Isian; onUbah: (isi: Isian) => void; onHapus?: () => void }) {
  const id = useId();
  const ubah = (sebagian: Partial<Isian>) => onUbah({ ...isi, ...sebagian });
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-xl border p-4">
      <legend className="sr-only">{isi.nama || "Pencarian baru"}</legend>
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor={`${id}-n`} className="font-semibold">Nama pencarian</label>
          {onHapus && (
            <button type="button" className="cursor-pointer rounded-lg px-1 font-medium text-danger" onClick={onHapus}>
              Hapus
            </button>
          )}
        </div>
        <Input id={`${id}-n`} className="mt-1.5" maxLength={40} placeholder="Misalnya: Desain" value={isi.nama} onChange={(e) => ubah({ nama: e.target.value })} />
      </div>
      <Kolom label="Judul pekerjaan" placeholder="product designer, ui designer" bantuan="Pisahkan dengan koma. Cukup salah satu yang ada di judulnya." value={isi.judul} onChange={(e) => ubah({ judul: e.target.value })} />
      <Kolom label="Judul yang dihindari" placeholder="intern, manager" value={isi.hindari} onChange={(e) => ubah({ hindari: e.target.value })} />
      <Kolom label="Wilayah" bantuan="Yang hanya tertulis Remote tetap ditampilkan sebagai Perlu dicek." value={isi.wilayah} onChange={(e) => ubah({ wilayah: e.target.value })} />
      <div role="group" aria-labelledby={`${id}-b`}>
        <span id={`${id}-b`} className="font-semibold">Bentuk kerja</span>
        <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
          {BENTUK.map((b) => (
            <label key={b} className="flex h-9 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-4 accent-accent" checked={isi.bentuk.includes(b)} onChange={(e) => ubah({ bentuk: BENTUK.filter((x) => (x === b ? e.target.checked : isi.bentuk.includes(x))) })} />
              {NAMA_BENTUK[b]}
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2">
        <span className="font-semibold">Diposting paling lama</span>
        <Input type="number" inputMode="numeric" min={1} max={UMUR_MAKS} className="w-20" value={isi.umur} onChange={(e) => ubah({ umur: e.target.value })} />
        hari
      </label>
    </fieldset>
  );
}

/** `kriteria` null = belum pernah diisi. */
export function PanelKriteria({ kriteria, onTersimpan, onTutup }: { kriteria: Kriteria | null; onTersimpan: () => void; onTutup: () => void }) {
  const [awal] = useState(() => ({ daftar: kriteria ? kriteria.pencarian.map(keIsian) : [keIsian()], abaikan: gabung(kriteria?.abaikan_perusahaan ?? []) }));
  const [daftar, setDaftar] = useState(awal.daftar);
  const [abaikan, setAbaikan] = useState(awal.abaikan);
  const { sibuk, galat, jalankan } = useKerja();
  const berubah = daftar !== awal.daftar || abaikan !== awal.abaikan;

  const simpan = async () => {
    const berhasil = await jalankan(() => api("/kriteria", { pencarian: daftar.map(dariIsian), abaikan_perusahaan: pisah(abaikan) }, "PUT"), "Kriteria tersimpan");
    if (!berhasil) return;
    onTersimpan();
    onTutup();
  };

  return (
    <Panel judul="Kriteria pencarian" onTutup={() => (!berubah || confirm("Perubahan belum disimpan. Tutup saja?")) && onTutup()}>
      <form className="flex flex-col gap-5" onSubmit={(e) => (e.preventDefault(), void simpan())}>
        {daftar.map((isi) => (
          <Satu
            key={isi.kunci}
            isi={isi}
            onUbah={(baru) => setDaftar((d) => d.map((x) => (x.kunci === baru.kunci ? baru : x)))}
            onHapus={daftar.length > 1 ? () => setDaftar((d) => d.filter((x) => x.kunci !== isi.kunci)) : undefined}
          />
        ))}
        {daftar.length < PENCARIAN_MAKS && (
          <Button type="button" variant="outline" className="self-start" onClick={() => setDaftar((d) => [...d, keIsian()])}>
            <Plus /> Tambah pencarian
          </Button>
        )}
        <Kolom label="Perusahaan yang diabaikan" placeholder="Opsional" value={abaikan} onChange={(e) => setAbaikan(e.target.value)} />
        <Galat pesan={galat} />
        <Button className="self-end" disabled={sibuk || !berubah}>{sibuk ? "Menyimpan" : "Simpan"}</Button>
      </form>
    </Panel>
  );
}
