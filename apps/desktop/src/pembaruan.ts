/** Mengunduh versi baru di latar. Dipasang saat aplikasinya tersembunyi dan menganggur, saat keluar, atau saat diminta. */
import fs from "node:fs";
import type { StatusPembaruan } from "@rolecub/core";
import { Galat } from "./galat";

export const JEDA_CEK_MS = 4 * 3_600_000;

/** Bagian electron-updater yang dipakai. */
export type Pengunduh = {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  disableWebInstaller: boolean;
  on(peristiwa: "update-downloaded", terima: (info: { version: string }) => void): unknown;
  on(peristiwa: "error", terima: (galat: Error) => void): unknown;
  checkForUpdates(): Promise<{ isUpdateAvailable: boolean; updateInfo: { version: string }; downloadPromise?: Promise<unknown> | null } | null>;
  quitAndInstall(diam: boolean, bukaLagi: boolean): void;
};
type Alat = {
  versi: string;
  /** null = tidak dipasang lewat pemasang, jadi tidak bisa diperbarui. */
  pengunduh: Pengunduh | null;
  /** Penanda bahwa sesudah dipasang aplikasinya dibuka tersembunyi lagi. */
  penanda: string;
  siarkan: (status: StatusPembaruan) => void;
};

export class Pembaruan {
  private siap: string | null = null;
  private mengunduh: string | null = null;
  private terakhir = 0;

  constructor(private alat: Alat) {
    const { pengunduh } = alat;
    if (!pengunduh) return;
    pengunduh.autoDownload = true;
    pengunduh.autoInstallOnAppQuit = true;
    pengunduh.disableWebInstaller = true;
    pengunduh.on("update-downloaded", ({ version }) => {
      this.siap = version;
      this.mengunduh = null;
      alat.siarkan(this.status());
    });
    // tanpa internet atau GitHub sedang gangguan: dicoba lagi di pemeriksaan berikutnya
    pengunduh.on("error", (galat) => console.error("Pembaruan:", galat.message));
  }

  status = (): StatusPembaruan => ({ versi: this.alat.versi, bisa: !!this.alat.pengunduh, mengunduh: this.mengunduh, siap: this.siap });

  /** Dipanggil berkala. `menganggur` = tidak ada jendela yang terlihat dan tidak ada pekerjaan yang berjalan. */
  periksa(menganggur: boolean, sekarang = Date.now()) {
    if (this.siap) {
      if (menganggur) this.pasang(true);
      return;
    }
    if (!this.alat.pengunduh || sekarang - this.terakhir < JEDA_CEK_MS) return;
    this.tanya(sekarang).catch(() => {});
  }

  /** Diminta pengguna: dicek sekarang juga, dan kegagalannya diberitahukan. */
  async cek(): Promise<StatusPembaruan> {
    if (!this.alat.pengunduh) throw new Galat(409, "Aplikasi ini tidak dipasang lewat pemasang, jadi tidak bisa diperbarui dari sini");
    if (!this.siap)
      await this.tanya().catch(() => {
        throw new Galat(503, "Pembaruan tidak bisa dicek. Periksa internet, lalu coba lagi.");
      });
    return this.status();
  }

  private async tanya(sekarang = Date.now()) {
    this.terakhir = sekarang;
    const hasil = await this.alat.pengunduh!.checkForUpdates();
    if (!hasil?.isUpdateAvailable || this.siap) return;
    this.ubahUnduhan(hasil.updateInfo.version);
    hasil.downloadPromise?.catch(() => this.ubahUnduhan(null));
  }

  private ubahUnduhan(versi: string | null) {
    this.mengunduh = versi;
    this.alat.siarkan(this.status());
  }

  pasang(tersembunyi = false) {
    if (!this.siap || !this.alat.pengunduh) return;
    if (tersembunyi) fs.writeFileSync(this.alat.penanda, "");
    this.alat.pengunduh.quitAndInstall(true, true);
  }
}

/** true = aplikasinya baru diperbarui di latar, jadi jendelanya tidak perlu muncul. */
export function ambilPenanda(penanda: string) {
  const ada = fs.existsSync(penanda);
  if (ada) fs.rmSync(penanda);
  return ada;
}
