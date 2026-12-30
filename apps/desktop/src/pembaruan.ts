/** Mengunduh versi baru di latar. Dipasang saat aplikasinya tersembunyi dan menganggur, saat keluar, atau saat diminta. */
import fs from "node:fs";
import type { StatusPembaruan } from "@rolecub/core";

export const JEDA_CEK_MS = 4 * 3_600_000;

/** Bagian electron-updater yang dipakai. */
export type Pengunduh = {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  disableWebInstaller: boolean;
  on(peristiwa: "update-downloaded", terima: (info: { version: string }) => void): unknown;
  on(peristiwa: "error", terima: (galat: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(diam: boolean, bukaLagi: boolean): void;
};
type Alat = {
  /** null = tidak dipasang lewat pemasang, jadi tidak bisa diperbarui. */
  pengunduh: Pengunduh | null;
  /** Penanda bahwa sesudah dipasang aplikasinya dibuka tersembunyi lagi. */
  penanda: string;
  siarkan: (status: StatusPembaruan) => void;
};

export class Pembaruan {
  private siap: string | null = null;
  private terakhir = 0;

  constructor(private alat: Alat) {
    const { pengunduh } = alat;
    if (!pengunduh) return;
    pengunduh.autoDownload = true;
    pengunduh.autoInstallOnAppQuit = true;
    pengunduh.disableWebInstaller = true;
    pengunduh.on("update-downloaded", ({ version }) => {
      this.siap = version;
      alat.siarkan(this.status());
    });
    // tanpa internet atau GitHub sedang gangguan: dicoba lagi di pemeriksaan berikutnya
    pengunduh.on("error", (galat) => console.error("Pembaruan:", galat.message));
  }

  status = (): StatusPembaruan => ({ siap: this.siap });

  /** Dipanggil berkala. `menganggur` = tidak ada jendela yang terlihat dan tidak ada pekerjaan yang berjalan. */
  periksa(menganggur: boolean, sekarang = Date.now()) {
    if (this.siap) {
      if (menganggur) this.pasang(true);
      return;
    }
    if (!this.alat.pengunduh || sekarang - this.terakhir < JEDA_CEK_MS) return;
    this.terakhir = sekarang;
    this.alat.pengunduh.checkForUpdates().catch(() => {});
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
