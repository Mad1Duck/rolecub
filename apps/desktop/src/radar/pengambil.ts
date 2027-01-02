/** Mengambil lowongan dari sampel perusahaan dan menyimpan yang lolos saringan sedikit demi sedikit. Yang terputus dilanjutkan pada hari yang sama. */
import { createHash } from "node:crypto";
import { type Db, kode, transaksi } from "../db";
import { alamatApi, BURSA, type Bursa, type Kriteria, type RincianRadar } from "@rolecub/core";
import { halaman } from "./bursa";
import { gantiHasil, saringKe } from "./kriteria";
import { API, BERAKHIR, daftar, folderIndeks, type Kemajuan, lengkapi, type Papan, UA } from "./papan";
import { daftarMentah, type Mentah, type MentahBursa, rapikan, rapikanBursa } from "./seragam";

const SEKALI = 60;
const PARALEL = 6;

type Jawaban = { papan: Papan; status: string; lowongan: Mentah[] };
export type Kabar = { kemajuan: string; rincian: RincianRadar } | { tersimpan: number };
const kunci = ([sistem, nama]: readonly [string, string]) => `${sistem}\t${nama}`;
const beres = (status: string) => status === "ok" || status === "404";

export async function ambilPapan(papan: Papan): Promise<Jawaban> {
  try {
    const res = await fetch(alamatApi(papan), { headers: UA, signal: AbortSignal.timeout(45_000) });
    if (!res.ok) return { papan, status: String(res.status), lowongan: [] };
    const d = await res.json();
    return { papan, status: "ok", lowongan: daftarMentah(papan[0], d).map((x) => rapikan(papan[0], x)).filter((x) => x !== null) };
  } catch (error) {
    return { papan, status: (error as Error).name || "Error", lowongan: [] };
  }
}

/** Angka 0-1 yang tetap untuk papan ini. Sampel = angka terkecil, jadi acak merata dan tidak bergantung pada urutan datangnya indeks. */
export const prioritas = (benih: number, [sistem, nama]: Papan) => Number(`0x${createHash("sha256").update(`${benih}/${sistem}/${nama.toLowerCase()}`).digest("hex").slice(0, 13)}`) / 16 ** 13;

/** `sampel` = papan berisi lowongan yang diambil; `benih` yang sama memilih perusahaan yang sama. */
export type Umum = { sampel: number; benih: number; bursa?: Bursa[] };
export const UMUM: Umum = { sampel: 1400, benih: 1, bursa: Object.keys(BURSA) as Bursa[] };

export function dikenal(data: string, u: Umum, abaikan: string[] = [], hari = ""): Papan[] {
  const abai = new Set(abaikan.map((x) => x.toLowerCase()));
  return daftar(data)
    .filter(([s, p]) => s in API && hari < (BERAKHIR[s] ?? "9999") && !abai.has(p.toLowerCase()))
    .map((p) => [prioritas(u.benih, p), p] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);
}

type Tersimpan = { papan: readonly [sistem: string, nama: string]; status: string; lowongan: (Mentah & Partial<MentahBursa>)[] };
export function simpan(db: Db, { papan: [sistem, nama], status, lowongan }: Tersimpan, hari: string) {
  db.prepare("INSERT OR REPLACE INTO papan VALUES(?,?,?,?,?)").run(sistem, nama, hari, status, lowongan.length);
  const masuk = db.prepare(`INSERT INTO lowongan(link,sistem,papan,judul,lokasi,remote,bentuk,posting,tenggat,isi,pertama,terakhir,id) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11,?12)
    ON CONFLICT(link) DO UPDATE SET judul=?4,lokasi=?5,remote=?6,bentuk=?7,posting=?8,tenggat=?9,isi=?10,terakhir=?11`);
  // isi hanya untuk calon yang akan dibaca, supaya berkasnya kecil
  for (const b of lowongan) masuk.run(b.link, sistem, b.perusahaan ?? nama, b.judul, b.lokasi, b.remote ? 1 : 0, b.bentuk, b.posting, b.tenggat, b.remote ? b.isi : "", hari, kode(b.link));
}

type Alat = { umum: Umum; ambil: typeof ambilPapan; halaman: (sistem: Bursa) => AsyncIterable<unknown[]>; indeks: (gagal: string[]) => AsyncGenerator<Kemajuan> };

export class Pengambil {
  private readonly sudah: Map<string, number>;
  /** Yang gagal dicoba sekali lagi di tahap akhir, bukan terus-menerus. */
  private readonly dicoba = new Set<string>();
  private beruntunGagal = 0;
  private bursaKini?: { sistem: Bursa; jumlah: number };
  private terbaru: RincianRadar["terbaru"] = [];
  private readonly alat: Alat;

  /** `kriteria` dibaca ulang tiap kali dipakai, karena bisa diubah selagi pengambilan berjalan. */
  constructor(private db: Db, private data: string, private kriteria: () => Kriteria, private hari: string, private lapor: (kabar: Kabar) => void, alat: Partial<Alat> = {}) {
    this.alat = { umum: UMUM, ambil: ambilPapan, halaman, indeks: (gagal) => lengkapi(data, gagal), ...alat };
    const baris = db.prepare("SELECT sistem, papan, jumlah FROM papan WHERE hari=? AND status IN ('ok','404')").all(hari) as { sistem: Papan[0]; papan: string; jumlah: number }[];
    this.sudah = new Map(baris.map((r) => [kunci([r.sistem, r.papan]), r.jumlah]));
  }

  private belum = (p: Papan) => !this.sudah.has(kunci(p));
  private baru = (p: Papan) => this.belum(p) && !this.dicoba.has(kunci(p));
  private dikenal = () => dikenal(this.data, this.alat.umum, this.kriteria().abaikan_perusahaan, this.hari);
  private mendata = (halaman = "") => this.kemajuan(`Mendata perusahaan${halaman} · ${this.sudah.size} perusahaan sudah diperiksa`);
  private kemajuan = (kemajuan: string) => this.lapor({ kemajuan, rincian: this.rincian() });

  /** Keadaan tiap sumber, untuk ditampilkan. */
  private rincian(): RincianRadar {
    const baris = this.db.prepare("SELECT sistem, max(status) status, sum(jumlah > 0) isi, sum(jumlah) lowongan FROM papan WHERE hari=? GROUP BY sistem").all(this.hari) as { sistem: string; status: string; isi: number; lowongan: number }[];
    const hari = new Map(baris.map((r) => [r.sistem, r]));
    const sumber: RincianRadar["sumber"] = (this.alat.umum.bursa ?? []).map((sistem) => {
      const r = hari.get(sistem);
      if (this.bursaKini?.sistem === sistem) return { sistem, keadaan: "jalan", lowongan: this.bursaKini.jumlah };
      return { sistem, keadaan: !r ? "menunggu" : r.status === "ok" ? "selesai" : "gagal", lowongan: r?.lowongan ?? 0 };
    });
    let isi = 0;
    for (const sistem of Object.keys(API) as Papan[0][]) {
      const r = hari.get(sistem);
      if (!r && this.hari >= (BERAKHIR[sistem] ?? "9999")) continue;
      isi += r?.isi ?? 0;
      sumber.push({ sistem, keadaan: r ? "jalan" : "menunggu", lowongan: r?.lowongan ?? 0, perusahaan: r?.isi ?? 0 });
    }
    const total = this.alat.umum.sampel;
    return { sumber, perusahaan: { selesai: Math.min(isi, total), total }, terbaru: this.terbaru };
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
      return saringKe(this.db, jawaban.flatMap((j) => j.lowongan.map((b) => ({ ...b, id: kode(b.link), papan: j.papan[1] }))), this.kriteria(), this.hari);
    });
    const berisi = jawaban.filter((j) => j.lowongan.length).slice(-6);
    if (berisi.length) this.terbaru = berisi.map((j) => ({ sistem: j.papan[0], papan: j.papan[1], lowongan: j.lowongan.length }));
    this.beruntunGagal = jawaban.some((j) => beres(j.status)) ? 0 : this.beruntunGagal + 1;
    if (this.beruntunGagal === 3) throw new Error("Perusahaan tidak bisa dihubungi. Periksa internet.");
    if (tersimpan) this.lapor({ tersimpan });
  }

  /** Situs lowongan, disimpan tiap halaman. Yang gagal tidak menghentikan pengambilan dari perusahaan. */
  private async ambilBursa() {
    for (const sistem of this.alat.umum.bursa ?? []) {
      const papan = [sistem, sistem] as const;
      if (this.sudah.has(kunci(papan))) continue;
      let jumlah = 0;
      const catat = () => {
        this.bursaKini = { sistem, jumlah };
        this.kemajuan(`Mengambil lowongan dari ${BURSA[sistem].nama}`);
      };
      catat();
      let status = "ok";
      try {
        for await (const mentah of this.alat.halaman(sistem)) {
          const lowongan = mentah.map((x) => rapikanBursa(sistem, x));
          jumlah += lowongan.length;
          const tersimpan = transaksi(this.db, () => {
            simpan(this.db, { papan, status: "sebagian", lowongan }, this.hari);
            return saringKe(this.db, lowongan.map((b) => ({ ...b, id: kode(b.link), papan: b.perusahaan })), this.kriteria(), this.hari);
          });
          if (tersimpan) this.lapor({ tersimpan });
          catat();
        }
        this.sudah.set(kunci(papan), jumlah);
      } catch (error) {
        status = (error as Error).message || "Error";
      }
      this.bursaKini = undefined;
      this.db.prepare("INSERT OR REPLACE INTO papan VALUES(?,?,?,?,?)").run(sistem, sistem, this.hari, status, jumlah);
    }
  }

  /** Selagi daftar belum lengkap: ambil papan yang sudah dikenal yang nantinya juga masuk sampel. */
  private async cicil([selesai, total]: Kemajuan) {
    const { sampel, benih } = this.alat.umum;
    const semua = this.dikenal();
    // indeks bulan lalu sudah lengkap; tanpa itu, jumlah akhirnya diperkirakan dari halaman yang sudah ada
    const perkiraan = folderIndeks(this.data).length === 1 ? (semua.length * total) / Math.max(selesai, 1) : semua.length;
    const batas = sampel / Math.max(perkiraan, 1);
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
    const { sampel } = this.alat.umum;
    const gagal: string[] = [];
    this.kemajuan("Menyiapkan daftar perusahaan");
    await this.ambilBursa();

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
      const cadangan = this.dikenal().slice(0, Math.floor(sampel / 3)).filter(this.baru).slice(0, SEKALI);
      if (cadangan.length) {
        await this.blok(cadangan);
        this.mendata();
      } else if (!antre.length) await new Promise<void>((r) => (bangunkan = r));
    }

    const semua = this.dikenal();
    if (!semua.length) throw new Error(`Daftar perusahaan belum bisa diambil: ${gagal.join("; ").slice(0, 200)}`);
    let isi = 0;
    for (let i = 0; i < semua.length && isi < sampel; i += SEKALI) {
      const blok = semua.slice(i, i + SEKALI);
      const tugas = blok.filter(this.belum);
      if (tugas.length) await this.blok(tugas);
      isi += blok.filter((p) => (this.sudah.get(kunci(p)) ?? 0) > 0).length;
      this.kemajuan(`Mengambil lowongan: ${Math.min(isi, sampel)} dari ${sampel} perusahaan`);
    }
    await this.ambilBursa(); // yang tadi gagal dicoba sekali lagi
    const n = this.db.prepare("SELECT count(*) semua, coalesce(sum(status='ok'),0) ok, coalesce(sum(status='404'),0) hilang FROM papan WHERE hari=?").get(this.hari) as { semua: number; ok: number; hilang: number };
    const rusak = n.semua - n.ok - n.hilang;
    if (n.ok <= rusak) throw new Error(`Kebanyakan perusahaan tidak bisa dihubungi (${rusak} gagal, ${n.ok} berhasil). Hasil lama dipertahankan.`);
    this.gantiHasil();
    this.kemajuan("Menyimpan hasil");
    return gagal;
  }

  /** Di akhir: hasil lama diganti seluruhnya dengan yang terlihat pada pengambilan ini. Lamaran tidak diubah. */
  private gantiHasil = () => transaksi(this.db, () => gantiHasil(this.db, this.kriteria(), this.hari, this.hari));
}
