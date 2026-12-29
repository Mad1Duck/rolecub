/** Mengambil lowongan dari sampel perusahaan dan menyimpan yang lolos saringan sedikit demi sedikit. Yang terputus dilanjutkan pada hari yang sama. */
import { createHash } from "node:crypto";
import { type Db, kode, transaksi } from "../db";
import type { Kriteria } from "./kriteria";
import { API, daftar, folderIndeks, type Kemajuan, lengkapi, type Papan, UA } from "./papan";
import { type Mentah, rapikan, saring } from "./saring";

const SEKALI = 60;
const PARALEL = 6;

type Jawaban = { papan: Papan; status: string; lowongan: Mentah[] };
export type Kabar = { kemajuan: string } | { tersimpan: number };
const kunci = ([sistem, nama]: Papan) => `${sistem}\t${nama}`;
const beres = (status: string) => status === "ok" || status === "404";

export async function ambilPapan(papan: Papan): Promise<Jawaban> {
  try {
    const res = await fetch(API[papan[0]].replace("{}", encodeURIComponent(papan[1])), { headers: UA, signal: AbortSignal.timeout(45_000) });
    if (!res.ok) return { papan, status: String(res.status), lowongan: [] };
    const d = (await res.json()) as any;
    return { papan, status: "ok", lowongan: ((Array.isArray(d) ? d : d.jobs) ?? []).map((x: unknown) => rapikan(papan[0], x)).filter(Boolean) };
  } catch (error) {
    return { papan, status: (error as Error).name || "Error", lowongan: [] };
  }
}

/** Angka 0-1 yang tetap untuk papan ini. Sampel = angka terkecil, jadi acak merata dan tidak bergantung pada urutan datangnya indeks. */
export const prioritas = (benih: number, [sistem, nama]: Papan) => Number(`0x${createHash("sha256").update(`${benih}/${sistem}/${nama.toLowerCase()}`).digest("hex").slice(0, 13)}`) / 16 ** 13;

export function dikenal(data: string, u: Kriteria["umum"]): Papan[] {
  const abai = new Set(u.abaikan_perusahaan.map((x) => x.toLowerCase()));
  return daftar(data)
    .filter(([s, p]) => u.sumber.includes(s) && !abai.has(p.toLowerCase()))
    .map((p) => [prioritas(u.benih, p), p] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);
}

export function simpan(db: Db, { papan: [sistem, nama], status, lowongan }: Jawaban, hari: string) {
  db.prepare("INSERT OR REPLACE INTO papan VALUES(?,?,?,?,?)").run(sistem, nama, hari, status, lowongan.length);
  const masuk = db.prepare(`INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11,?12)
    ON CONFLICT(link) DO UPDATE SET judul=?4,lokasi=?5,remote=?6,bentuk=?7,posting=?8,tenggat=?9,isi=?10,terakhir=?11`);
  // isi hanya untuk calon yang akan dibaca, supaya berkasnya kecil
  for (const b of lowongan) masuk.run(b.link, sistem, nama, b.judul, b.lokasi, b.remote ? 1 : 0, b.bentuk, b.posting, b.tenggat, b.remote ? b.isi : "", hari, kode(b.link));
}

type Alat = { ambil: typeof ambilPapan; indeks: (gagal: string[]) => AsyncGenerator<Kemajuan> };

export class Pengambil {
  private readonly sudah: Map<string, number>;
  /** Yang gagal dicoba sekali lagi di tahap akhir, bukan terus-menerus. */
  private readonly dicoba = new Set<string>();
  private beruntunGagal = 0;
  private readonly alat: Alat;

  constructor(private db: Db, private data: string, private atur: Kriteria, private hari: string, private lapor: (kabar: Kabar) => void, alat: Partial<Alat> = {}) {
    this.alat = { ambil: ambilPapan, indeks: (gagal) => lengkapi(data, gagal), ...alat };
    const baris = db.prepare("SELECT sistem, papan, jumlah FROM papan WHERE hari=? AND status IN ('ok','404')").all(hari) as { sistem: Papan[0]; papan: string; jumlah: number }[];
    this.sudah = new Map(baris.map((r) => [kunci([r.sistem, r.papan]), r.jumlah]));
  }

  private belum = (p: Papan) => !this.sudah.has(kunci(p));
  private baru = (p: Papan) => this.belum(p) && !this.dicoba.has(kunci(p));
  private mendata = (halaman = "") => this.lapor({ kemajuan: `Mendata perusahaan${halaman} · ${this.sudah.size} perusahaan sudah diperiksa` });

  /** Masukkan yang lolos saringan ke `hasil`; mengembalikan jumlahnya. */
  private saringKe(baris: (Mentah & { id: string })[]) {
    const masuk = this.db.prepare("INSERT INTO hasil VALUES(?,?,?) ON CONFLICT(id, pencarian) DO UPDATE SET status=excluded.status");
    let n = 0;
    for (const b of baris)
      for (const p of this.atur.pencarian) {
        const status = /^https?:\/\//.test(b.link) && saring(b, p, this.hari);
        if (status) n += Number(masuk.run(b.id, p.nama, status).changes);
      }
    return n;
  }

  private async blok(tugas: Papan[]) {
    const jawaban: Jawaban[] = [];
    const antre = [...tugas];
    await Promise.all(Array.from({ length: PARALEL }, async () => {
      for (let p = antre.shift(); p; p = antre.shift()) jawaban.push(await this.alat.ambil(p));
    }));
    const tersimpan = transaksi(this.db, () => {
      for (const j of jawaban) {
        this.dicoba.add(kunci(j.papan));
        simpan(this.db, j, this.hari);
        if (beres(j.status)) this.sudah.set(kunci(j.papan), j.lowongan.length);
      }
      return this.saringKe(jawaban.flatMap((j) => j.lowongan.map((b) => ({ ...b, id: kode(b.link) }))));
    });
    this.beruntunGagal = jawaban.some((j) => beres(j.status)) ? 0 : this.beruntunGagal + 1;
    if (this.beruntunGagal === 3) throw new Error("Perusahaan tidak bisa dihubungi. Periksa internet.");
    if (tersimpan) this.lapor({ tersimpan });
  }

  /** Selagi daftar belum lengkap: ambil papan yang sudah dikenal yang nantinya juga masuk sampel. */
  private async cicil([selesai, total]: Kemajuan) {
    const { jumlah_papan, benih } = this.atur.umum;
    const semua = dikenal(this.data, this.atur.umum);
    // indeks bulan lalu sudah lengkap; tanpa itu, jumlah akhirnya diperkirakan dari halaman yang sudah ada
    const perkiraan = folderIndeks(this.data).length === 1 ? (semua.length * total) / Math.max(selesai, 1) : semua.length;
    const batas = jumlah_papan / Math.max(perkiraan, 1);
    const tugas = semua.filter((p) => this.baru(p) && prioritas(benih, p) < batas);
    const halaman = `: ${selesai} dari ${total} halaman`;
    this.mendata(halaman);
    for (let i = 0; i < tugas.length; i += SEKALI) {
      await this.blok(tugas.slice(i, i + SEKALI));
      this.mendata(halaman);
    }
  }

  /** Mengembalikan halaman indeks yang gagal diunduh. */
  async jalan(): Promise<string[]> {
    const { umum } = this.atur;
    const gagal: string[] = [];
    this.lapor({ kemajuan: "Menyiapkan daftar perusahaan" });

    const antre: (Kemajuan | null)[] = [];
    let bangunkan = () => {};
    const taruh = (x: Kemajuan | null) => (antre.push(x), bangunkan());
    void (async () => {
      try {
        for await (const x of this.alat.indeks(gagal)) taruh(x);
      } catch (error) {
        gagal.push(`indeks: ${(error as Error).message}`);
      }
      taruh(null);
    })();
    // server indeks lambat, jadi selagi menunggunya sebagian kuota diisi dari papan yang sudah dikenal.
    // Hanya sepertiga, supaya situs yang belum terdata tetap kebagian.
    for (;;) {
      if (!antre.length) await new Promise((r) => setImmediate(r));
      const x = antre.shift();
      if (x === null) break;
      if (x) {
        await this.cicil(x);
        continue;
      }
      const cadangan = dikenal(this.data, umum).slice(0, Math.floor(umum.jumlah_papan / 3)).filter(this.baru).slice(0, SEKALI);
      if (cadangan.length) {
        await this.blok(cadangan);
        this.mendata();
      } else if (!antre.length) await new Promise<void>((r) => (bangunkan = r));
    }

    const semua = dikenal(this.data, umum);
    if (!semua.length) throw new Error(`Daftar perusahaan belum bisa diambil: ${gagal.join("; ").slice(0, 200)}`);
    let isi = 0;
    for (let i = 0; i < semua.length && isi < umum.jumlah_papan; i += SEKALI) {
      const blok = semua.slice(i, i + SEKALI);
      const tugas = blok.filter(this.belum);
      if (tugas.length) await this.blok(tugas);
      isi += blok.filter((p) => (this.sudah.get(kunci(p)) ?? 0) > 0).length;
      this.lapor({ kemajuan: `Mengambil lowongan: ${Math.min(isi, umum.jumlah_papan)} dari ${umum.jumlah_papan} perusahaan` });
    }
    const n = this.db.prepare("SELECT count(*) semua, coalesce(sum(status='ok'),0) ok, coalesce(sum(status='404'),0) hilang FROM papan WHERE hari=?").get(this.hari) as { semua: number; ok: number; hilang: number };
    const rusak = n.semua - n.ok - n.hilang;
    if (n.ok <= rusak) throw new Error(`Kebanyakan perusahaan tidak bisa dihubungi (${rusak} gagal, ${n.ok} berhasil). Hasil lama dipertahankan.`);
    this.gantiHasil();
    return gagal;
  }

  /** Di akhir: hasil lama diganti seluruhnya dengan yang terlihat pada pengambilan ini. Lamaran tidak diubah. */
  private gantiHasil() {
    const baris = this.db.prepare("SELECT * FROM lowongan WHERE terakhir=? AND remote=1").all(this.hari) as unknown as (Mentah & { id: string })[];
    transaksi(this.db, () => {
      this.db.exec("DELETE FROM hasil");
      this.saringKe(baris);
    });
  }
}
