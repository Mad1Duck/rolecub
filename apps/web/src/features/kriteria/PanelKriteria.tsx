import { BENTUK, type Bentuk, type Kriteria, type Pencarian, PERMINTAAN_MAKS, type StatusAi, UMUR_MAKS } from "@rolecub/core";
import { api, Button, cn, Input, isian } from "@rolecub/ui";
import { Plus, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { Galat } from "@/components";
import { Panel } from "@/components/Panel";
import { useKerja } from "@/useLoad";
import { MintaUsulan, Usulan } from "./Usulan";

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

type BantuanAi = { ai?: StatusAi; onCv: () => void };

/** Claude mengusulkan isi kolomnya; yang tersimpan tetap yang ditekan Simpan oleh pengguna. */
function IsiAi({ isi, onUbah, ai, onCv, sibuk, setSibuk }: { isi: Isian; onUbah: (isi: Isian) => void; ai: StatusAi; onCv: () => void; sibuk: boolean; setSibuk: (sibuk: boolean) => void }) {
  const [permintaan, setPermintaan] = useState("");
  const [sebelum, setSebelum] = useState<Isian>();
  const { galat, jalankan } = useKerja();
  // lewat aplikasi Claude usulannya untuk semua pencarian sekaligus, lihat MintaUsulan
  if (!ai.siap && ai.sambungan.aktif) return null;
  if (!ai.siap)
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface p-4">
        <p className="text-muted">Bisa diisi AI kalau API key Claude sudah dipasang.</p>
        <Button type="button" variant="outline" onClick={onCv}>Pasang</Button>
      </div>
    );
  const minta = async () => {
    setSibuk(true);
    await jalankan(async () => {
      const sekarang = dariIsian(isi);
      const usulan = await api<Pencarian>("/ai/kriteria", { permintaan, sekarang });
      onUbah({ ...keIsian(usulan), kunci: isi.kunci });
      setSebelum(isi);
    });
    setSibuk(false);
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <Kolom label="Isi dengan AI" placeholder="Misalnya: backend Go atau Node, bukan junior, boleh kontrak" bantuan={ai.cv ? "Kosongkan untuk memakai CV-mu saja." : undefined} maxLength={PERMINTAAN_MAKS} value={permintaan} onChange={(e) => setPermintaan(e.target.value)} />
      <Galat pesan={galat} />
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <p role="status" className="mr-auto text-[13px] text-muted">{sibuk ? "Claude sedang mengisi" : sebelum ? "Sudah diisi. Periksa, lalu simpan." : ""}</p>
        {sebelum && !sibuk && (
          <button type="button" className="cursor-pointer rounded-lg px-1 font-medium text-accent" onClick={() => (onUbah(sebelum), setSebelum(undefined))}>
            Kembalikan
          </button>
        )}
        <Button type="button" variant="outline" disabled={sibuk || (!permintaan.trim() && !ai.cv)} onClick={() => void minta()}>
          <Sparkles /> {sibuk ? "Mengisi" : "Isi"}
        </Button>
      </div>
    </div>
  );
}

function Satu({ isi, onUbah, onHapus, ai, onCv, sibuk, setSibuk }: { isi: Isian; onUbah: (isi: Isian) => void; onHapus?: () => void; sibuk: boolean; setSibuk: (sibuk: boolean) => void } & BantuanAi) {
  const id = useId();
  const ubah = (sebagian: Partial<Isian>) => onUbah({ ...isi, ...sebagian });
  return (
    <fieldset disabled={sibuk} className="flex min-w-0 flex-col gap-4 rounded-xl border p-4">
      <legend className="sr-only">{isi.nama || "Pencarian baru"}</legend>
      {ai && <IsiAi isi={isi} onUbah={onUbah} ai={ai} onCv={onCv} sibuk={sibuk} setSibuk={setSibuk} />}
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

/** `kriteria` null = belum pernah diisi. `ai` hanya ada di aplikasi desktop. */
export function PanelKriteria({ kriteria, ai, onAi, onCv, onTersimpan, onTutup }: { kriteria: Kriteria | null; onAi: (ai: StatusAi) => void; onTersimpan: () => void; onTutup: () => void } & BantuanAi) {
  const [mengisi, setMengisi] = useState(false);
  const [awal] = useState(() => ({ daftar: kriteria ? kriteria.pencarian.map(keIsian) : [keIsian()], abaikan: gabung(kriteria?.abaikan_perusahaan ?? []) }));
  const [daftar, setDaftar] = useState(awal.daftar);
  const [abaikan, setAbaikan] = useState(awal.abaikan);
  const [disesuaikan, setDisesuaikan] = useState("");
  const { sibuk, galat, jalankan } = useKerja();
  const usulan = ai?.sambungan.usulan;
  const berubah = daftar !== awal.daftar || abaikan !== awal.abaikan;

  const simpan = async () => {
    const berhasil = await jalankan(() => api("/kriteria", { pencarian: daftar.map(dariIsian), abaikan_perusahaan: pisah(abaikan) }, "PUT"), "Kriteria tersimpan");
    if (!berhasil) return;
    onTersimpan();
    onTutup();
  };

  return (
    <Panel judul="Kriteria pencarian" onTutup={() => (!berubah || confirm("Perubahan belum disimpan. Tutup saja?")) && onTutup()}>
      {usulan && kriteria && usulan.id !== disesuaikan ? (
        <Usulan
          usulan={usulan}
          kriteria={kriteria}
          onUbah={onAi}
          onSetuju={() => (onTersimpan(), onTutup())}
          onSesuaikan={() => {
            if (berubah && !confirm("Perubahan yang belum disimpan akan diganti dengan usulan Claude. Lanjutkan?")) return;
            setDaftar(usulan.kriteria.pencarian.map(keIsian));
            setAbaikan(gabung(usulan.kriteria.abaikan_perusahaan));
            setDisesuaikan(usulan.id);
          }}
        />
      ) : (
        kriteria && ai?.sambungan.utama && ai.cv && !disesuaikan && <MintaUsulan onUbah={onAi} />
      )}
      {disesuaikan && <p role="status" className="text-muted">Usulan Claude sudah diisikan di bawah. Ubah seperlunya, lalu simpan.</p>}
      <form className="flex flex-col gap-5" onSubmit={(e) => (e.preventDefault(), void simpan())}>
        {daftar.map((isi) => (
          <Satu
            key={isi.kunci}
            isi={isi}
            ai={ai}
            onCv={onCv}
            sibuk={mengisi}
            setSibuk={setMengisi}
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
        <Button className="self-end" disabled={sibuk || mengisi || !berubah}>{sibuk ? "Menyimpan" : "Simpan"}</Button>
      </form>
    </Panel>
  );
}
