/** Kapan lowongan diambil: tiap pukul 06.00 WIB selama aplikasi menyala, dan yang terlewat dikejar saat dibuka. */
import { hariIni, type Kriteria, type RincianRadar, type StatusRadar } from "@rolecub/core";
import { type Db, setelan } from "../db";
import { Galat } from "../galat";
import { bacaKriteria, terapkanKriteria } from "./kriteria";
import type { PesanRadar } from "./proses";

const JAM = 3_600_000;
const HARI = 24 * JAM;
const COBA_MAKS = 3;

/** Pukul 06.00 WIB terakhir sebelum `kini`. WIB = UTC+7, tanpa perubahan musim. */
export const jadwalTerakhir = (kini: number) => Math.floor((kini + 1 * JAM) / HARI) * HARI - 1 * JAM;

/** Menjalankan satu pengambilan; mengembalikan cara menghentikannya. */
export type Jalankan = (hari: string, terima: (pesan: PesanRadar) => void) => () => void;

/** Dipanggil sesudah daftarnya berganti: karena pengambilan selesai, atau karena kriterianya diubah pengguna. */
export type Sesudah = (karena: "pengambilan" | "kriteria") => void;

/** Dari mana lowongan datang: diambil sendiri (Radar) atau dari server akun (Sinkron). */
export interface Sumber {
  status(): StatusRadar;
  /** Dipanggil saat aplikasi dibuka, laptop bangun, dan tiap beberapa menit. */
  periksa(): void;
  mulai(): StatusRadar;
  simpanKriteria(kriteria: Kriteria): Promise<void>;
  lamaranBerubah(id: string): void;
  tutup(): void;
}

export class Radar implements Sumber {
  private berjalan = false;
  private kemajuan = "";
  private tersimpan = 0;
  private kabar: string | null = null;
  private rincian?: RincianRadar;
  private hentikan?: () => void;

  constructor(private db: Db, private jalankan: Jalankan, private siarkan: (status: StatusRadar) => void, private kini = Date.now, private sesudah: Sesudah = () => {}) {}

  private baca = (kunci: string) => setelan.baca(this.db, `radar_${kunci}`);
  private tulis = (kunci: string, nilai: string | null) => setelan.tulis(this.db, `radar_${kunci}`, nilai);

  status(): StatusRadar {
    const iso = (nilai: string | null) => (nilai ? new Date(Number(nilai)).toISOString() : null);
    return {
      berjalan: this.berjalan,
      kemajuan: this.kemajuan,
      tersimpan: this.tersimpan,
      rincian: this.rincian ?? JSON.parse(this.baca("rincian") ?? "null"),
      kabar: this.berjalan ? this.kabar : null,
      gagal: this.berjalan ? null : this.baca("gagal"),
      cobaLagi: this.berjalan ? null : iso(this.baca("coba_lagi")),
      berikutnya: new Date(jadwalTerakhir(this.kini()) + HARI).toISOString(),
      selesai: iso(this.baca("selesai")),
    };
  }

  periksa() {
    if (this.berjalan || !bacaKriteria(this.db)) return;
    const kini = this.kini();
    const ulang = this.baca("coba_lagi");
    if (ulang) {
      if (kini >= Number(ulang)) this.mulai();
      return;
    }
    const jadwal = jadwalTerakhir(kini);
    // yang sudah gagal tiga kali menunggu jadwal berikutnya
    if (Math.max(Number(this.baca("selesai")), Number(this.baca("menyerah"))) < jadwal) {
      this.tulis("percobaan", null);
      this.mulai();
    }
  }

  mulai() {
    if (this.berjalan) throw new Galat(409, "Pengambilan sedang berjalan");
    if (!bacaKriteria(this.db)) throw new Galat(409, "Isi kriteria pencarian dulu");
    // tanggalnya dikunci, supaya yang dilanjutkan lewat tengah malam tidak mengulang dari awal
    const kemarin = hariIni(new Date(this.kini() - HARI));
    const lama = this.baca("hari");
    const hari = lama && lama >= kemarin ? lama : hariIni(new Date(this.kini()));
    this.tulis("hari", hari);
    this.berjalan = true;
    this.kemajuan = "Menyiapkan";
    this.tersimpan = 0;
    this.kabar = new Date(this.kini()).toISOString();
    this.hentikan = this.jalankan(hari, (pesan) => this.terima(pesan));
    this.siarkan(this.status());
    return this.status();
  }

  private terima(pesan: PesanRadar) {
    if (!this.berjalan) return;
    this.kabar = new Date(this.kini()).toISOString();
    if ("kemajuan" in pesan) {
      this.kemajuan = pesan.kemajuan;
      this.rincian = pesan.rincian ?? this.rincian;
    } else if ("tersimpan" in pesan) this.tersimpan += pesan.tersimpan;
    else {
      this.berjalan = false;
      this.kemajuan = "";
      this.hentikan = undefined;
      const kini = this.kini();
      if ("selesai" in pesan) {
        this.tulis("selesai", String(kini));
        if (this.rincian) this.tulis("rincian", JSON.stringify(this.rincian));
        for (const k of ["hari", "gagal", "coba_lagi", "percobaan", "menyerah"]) this.tulis(k, null);
      } else {
        const ke = Number(this.baca("percobaan")) + 1;
        const lagi = ke < COBA_MAKS;
        this.tulis("gagal", pesan.gagal);
        this.tulis("percobaan", lagi ? String(ke) : null);
        this.tulis("coba_lagi", lagi ? String(kini + JAM) : null);
        if (!lagi) this.tulis("menyerah", String(kini));
      }
    }
    this.siarkan(this.status());
    if ("selesai" in pesan) this.sesudah("pengambilan");
  }

  async simpanKriteria(kriteria: Kriteria) {
    terapkanKriteria(this.db, kriteria, hariIni(new Date(this.kini())));
    this.sesudah("kriteria");
    this.periksa();
  }

  lamaranBerubah() {}

  tutup() {
    this.berjalan = false;
    this.hentikan?.();
  }
}
