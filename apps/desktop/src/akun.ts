/** Masuk ke server lewat browser. Tokennya tersimpan terkunci di akun.json, terpisah dari data lowongan. */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import type { Pengguna, StatusAkun } from "@rolecub/core";
import type { Brankas } from "./ai/ai";
import { Galat } from "./galat";
import { bukaPintu, type Pintu } from "./pintu";

const BATAS_MASUK = 5 * 60_000;
const BATAS_MINTA = 30_000;
type Berkas = { server: string; akun: Pengguna; token: string };

/** Jawaban server selain 2xx, atau 0 kalau servernya tidak terjangkau. */
export class GalatServer extends Galat {
  constructor(readonly kode: number, pesan: string) {
    super(503, pesan);
  }
}
export type Minta = <T>(method: string, alamat: string, isi?: unknown) => Promise<T>;

type Alat = {
  /** Tanpa garis miring di akhir. Kosong = aplikasi ini dibangun tanpa akun. */
  server: string;
  berkas: string;
  brankas: Brankas;
  bukaBrowser: (alamat: string) => Promise<unknown>;
  siarkan: (status: StatusAkun) => void;
  /** Akun yang dipakai berganti; null = tanpa akun. */
  ganti: (akun: Pengguna | null) => void;
  /** Akunnya sudah dihapus di server: datanya di laptop ini ikut dihapus. */
  buang: (akun: Pengguna) => void;
};

export class Akun {
  private simpanan: Berkas | null = null;
  private token?: string;
  private pesan = "";
  private menunggu?: Pintu & { alamat: string };

  constructor(private alat: Alat) {
    try {
      const isi = JSON.parse(fs.readFileSync(alat.berkas, "utf-8")) as Berkas;
      // akun di server lain tidak berlaku di sini. Id-nya dipakai sebagai nama folder.
      if (isi.server === alat.server && /^[\w-]{1,64}$/.test(isi.akun.id)) this.simpanan = isi;
    } catch {
      // belum pernah masuk
    }
  }

  akun = () => this.simpanan?.akun ?? null;
  status = (): StatusAkun => ({ tersedia: !!this.alat.server, akun: this.akun(), menunggu: !!this.menunggu, pesan: this.pesan });

  private kabari() {
    const status = this.status();
    this.alat.siarkan(status);
    return status;
  }

  /** Browser yang mengurus login Google, lalu mengantar kode sekali pakai ke port sementara di laptop ini. */
  async masuk() {
    if (!this.alat.server) throw new Galat(409, "Aplikasi ini dibangun tanpa akun");
    this.pesan = "";
    if (!this.menunggu) {
      const rahasia = randomBytes(32).toString("base64url");
      const pintu = await bukaPintu({
        milik: (q) => q.has("kode") || q.has("gagal"),
        terima: async (q) => {
          if (!q.get("kode")) throw new Error("Belum berhasil masuk. Coba lagi.");
          await this.tukar(q.get("kode")!, rahasia);
        },
        gagal: (pesan) => this.berhenti(pesan),
        berhasil: "Sudah masuk",
        batas: BATAS_MASUK,
      });
      const tantangan = createHash("sha256").update(rahasia).digest("hex");
      this.menunggu = { ...pintu, alamat: `${this.alat.server}/api/v1/akun/masuk?port=${pintu.port}&tantangan=${tantangan}` };
    }
    await this.alat.bukaBrowser(this.menunggu.alamat).catch(() => this.berhenti("Browser tidak bisa dibuka."));
    return this.kabari();
  }

  /** Berhenti menunggu browser. */
  berhenti(pesan = "") {
    this.menunggu?.tutup();
    this.menunggu = undefined;
    this.pesan = pesan;
    return this.kabari();
  }

  private async tukar(kode: string, rahasia: string) {
    const { token, akun } = await this.kirim<{ token: string; akun: Pengguna }>("POST", "/akun/tukar", { kode, rahasia });
    if (!/^[\w-]{1,64}$/.test(akun.id)) throw new GalatServer(0, "Jawaban server tidak dikenali");
    this.simpanan = { server: this.alat.server, akun, token: (await this.alat.brankas.kunci(token)).toString("base64") };
    fs.writeFileSync(this.alat.berkas, JSON.stringify(this.simpanan));
    this.token = token;
    this.berhenti();
    // masuk lagi ke akun yang sama juga: yang tertunda langsung dilanjutkan
    this.alat.ganti(akun);
  }

  private lupakan() {
    fs.rmSync(this.alat.berkas, { force: true });
    this.simpanan = null;
    this.token = undefined;
    this.pesan = "";
    this.alat.ganti(null);
    return this.kabari();
  }

  async keluar() {
    // sesi di server habis sendiri kalau sekarang tidak terjangkau
    if (this.simpanan) await this.minta("DELETE", "/akun/sesi").catch(() => {});
    return this.lupakan();
  }

  async hapus() {
    const akun = this.akun();
    if (!akun) throw new Galat(409, "Belum masuk");
    await this.minta("DELETE", "/akun/saya");
    const status = this.lupakan();
    this.alat.buang(akun);
    return status;
  }

  /** Permintaan ke server atas nama akun ini. */
  minta: Minta = async (method, alamat, isi) => {
    if (!this.simpanan) throw new GalatServer(401, "Belum masuk");
    const { token } = this.simpanan;
    try {
      this.token ??= await this.alat.brankas.buka(Buffer.from(token, "base64"));
    } catch {
      throw this.habis();
    }
    try {
      return await this.kirim(method, alamat, isi, this.token);
    } catch (error) {
      // sudah masuk lagi selagi permintaan ini berjalan: tokennya bukan yang ditolak
      if (error instanceof GalatServer && error.kode === 401 && this.simpanan?.token === token) throw this.habis();
      throw error;
    }
  };

  private habis() {
    this.pesan = "Masuk lagi untuk memperbarui lowongan.";
    this.kabari();
    return new GalatServer(401, this.pesan);
  }

  private async kirim<T>(method: string, alamat: string, isi?: unknown, token?: string): Promise<T> {
    let res: Response;
    let teks: string;
    try {
      res = await fetch(`${this.alat.server}/api/v1${alamat}`, {
        method,
        headers: { ...(isi ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: isi ? JSON.stringify(isi) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(BATAS_MINTA),
      });
      teks = await res.text();
    } catch {
      throw new GalatServer(0, "Server tidak bisa dihubungi. Periksa internet.");
    }
    let data: any = null;
    try {
      data = teks ? JSON.parse(teks) : null;
    } catch {
      throw new GalatServer(res.ok ? 0 : res.status, "Jawaban server tidak dikenali");
    }
    if (!res.ok) throw new GalatServer(res.status, data?.error?.details?.[0]?.message ?? data?.error?.message ?? "Server sedang bermasalah");
    return data as T;
  }
}
