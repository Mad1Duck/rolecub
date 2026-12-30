/** Formulir asli perusahaan, ditampilkan di dalam jendela aplikasi. Terpisah dari aplikasinya: sesi sendiri, tanpa jembatan. */
import fs from "node:fs";
import path from "node:path";
import { type StatusLamar, TINGGI_BILAH } from "@rolecub/core";
import { type BrowserWindow, session, shell, WebContentsView } from "electron";
import type { Ai } from "./ai/ai";
import { alamatFormulir } from "./ai/formulir";
import type { Lamar } from "./app";
import type { Db } from "./db";
import { Galat } from "./galat";
import { type HasilIsi, isiHalaman, susunIsian } from "./isian";

const DUNIA = 1001;
const CV = "#resume, #_systemfield_resume, #resume-upload-input, input[type=file][name=resume], input[type=file][data-ui=resume], input[type=file][name='candidate.cv']";
/** Halaman terima kasih Greenhouse dan Lever sesudah lamaran diterima. */
const TERKIRIM = /\/(confirmation|thanks)\/?$/;

export class FormulirJendela implements Lamar {
  private tampilan?: WebContentsView;
  private keadaan: StatusLamar = null;
  private cvTerpasang = false;

  constructor(private db: Db, private ai: Ai, private folderCv: string, private jendela: () => BrowserWindow | undefined, private siarkan: (status: StatusLamar) => void) {
    // sisa dari aplikasi yang mati mendadak
    this.hapusSalinan();
    const sesi = session.fromPartition("formulir");
    sesi.setPermissionRequestHandler((_isi, _izin, jawab) => jawab(false));
    sesi.on("will-download", (event) => event.preventDefault());
  }

  private hapusSalinan = () => fs.rmSync(this.folderCv, { recursive: true, force: true });

  status = () => this.keadaan;

  private ubah(isi: Partial<NonNullable<StatusLamar>>) {
    if (this.keadaan) this.siarkan((this.keadaan = { ...this.keadaan, ...isi }));
  }

  async buka(id: string) {
    const jendela = this.jendela();
    const l = this.db.prepare("SELECT id, sistem, papan, judul, link FROM lowongan WHERE id=?").get(id) as { id: string; sistem: string; papan: string; judul: string; link: string } | undefined;
    if (!jendela || !l) throw new Galat(404, "Lowongan tidak ditemukan");
    this.tutup();
    const tampilan = new WebContentsView({ webPreferences: { partition: "formulir", sandbox: true, contextIsolation: true, nodeIntegration: false } });
    this.tampilan = tampilan;
    this.keadaan = { id, judul: l.judul, perusahaan: l.papan, keadaan: "memuat", terisi: 0, kosong: [], pesan: "" };
    this.siarkan(this.keadaan);

    const { webContents: isi } = tampilan;
    isi.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void shell.openExternal(url);
      return { action: "deny" };
    });
    isi.on("will-navigate", (event) => /^https:/.test(event.url) || event.preventDefault());
    const pindah = (_event: unknown, url: string) => {
      if (this.tampilan === tampilan && TERKIRIM.test(new URL(url).pathname)) this.ubah({ keadaan: "terkirim", kosong: [], pesan: "" });
    };
    isi.on("did-navigate", pindah);
    isi.on("did-navigate-in-page", (event, url, utama) => utama && pindah(event, url));

    jendela.contentView.addChildView(tampilan);
    this.atur();
    try {
      await isi.loadURL(alamatFormulir(l));
    } catch (error) {
      if (this.tampilan === tampilan) this.ubah({ keadaan: "gagal", pesan: `Formulir tidak bisa dibuka (${(error as { code?: string }).code ?? "gagal"}).` });
      return;
    }
    if (this.tampilan === tampilan && this.keadaan?.keadaan === "memuat") await this.isiUlang();
  }

  /** Mengisi kolom yang masih kosong; yang sudah terisi tidak ditimpa. */
  async isiUlang() {
    const { tampilan, keadaan } = this;
    if (!tampilan || !keadaan) throw new Galat(409, "Tidak ada formulir yang terbuka");
    const jalankan = <T>(kode: string) => tampilan.webContents.executeJavaScriptInIsolatedWorld(DUNIA, [{ code: kode }]) as Promise<T>;
    try {
      const ada = await jalankan<boolean>(`(async () => { for (let i = 0; i < 60; i++) { if (document.querySelectorAll("input:not([type=hidden])").length > 2) return true; await new Promise((r) => setTimeout(r, 300)); } return false; })()`);
      if (!ada) return this.ubah({ keadaan: "gagal", pesan: "Formulirnya tidak ditemukan. Lowongannya mungkin sudah ditutup." });
      // formulir ditulis ulang oleh React sesaat sesudah tampil
      await new Promise((r) => setTimeout(r, 800));
      const isian = susunIsian(this.ai.draf(keadaan.id), this.ai.kontak());
      const hasil = await jalankan<HasilIsi>(`(${isiHalaman.toString()})(${JSON.stringify(isian)})`);
      const cv = await this.pasangCv(tampilan);
      if (this.tampilan !== tampilan) return;
      this.ubah({ keadaan: "siap", terisi: hasil.terisi, kosong: cv ? hasil.kosong : ["CV", ...hasil.kosong], pesan: "" });
    } catch (error) {
      console.error(error);
      if (this.tampilan === tampilan) this.ubah({ keadaan: "siap", pesan: "Tidak semua kolom bisa diisi otomatis. Lengkapi sendiri." });
    }
  }

  /** Browser melarang skrip memilih berkas, jadi dipasang lewat protokol DevTools. */
  private async pasangCv(tampilan: WebContentsView) {
    const cv = this.ai.cv();
    if (this.cvTerpasang) return true;
    if (!cv) return false;
    const { debugger: alat } = tampilan.webContents;
    fs.mkdirSync(this.folderCv, { recursive: true });
    const berkas = path.join(this.folderCv, path.basename(cv.nama).replace(/[<>:"/\\|?*]/g, "_"));
    fs.writeFileSync(berkas, cv.berkas);
    alat.attach("1.3");
    try {
      const { root } = await alat.sendCommand("DOM.getDocument", { depth: 0 });
      const { nodeId } = await alat.sendCommand("DOM.querySelector", { nodeId: root.nodeId, selector: CV });
      if (!nodeId) return false;
      await alat.sendCommand("DOM.setFileInputFiles", { nodeId, files: [berkas] });
      return (this.cvTerpasang = true);
    } finally {
      alat.detach();
    }
  }

  /** Di bawah bilah aplikasi, mengikuti ukuran jendela. */
  atur() {
    const jendela = this.jendela();
    if (!jendela || !this.tampilan) return;
    const { width, height } = jendela.getContentBounds();
    const atas = Math.round(TINGGI_BILAH * jendela.webContents.getZoomFactor());
    this.tampilan.setBounds({ x: 0, y: atas, width, height: Math.max(0, height - atas) });
  }

  tutup() {
    if (this.tampilan) {
      this.jendela()?.contentView.removeChildView(this.tampilan);
      this.tampilan.webContents.close();
      this.tampilan = undefined;
    }
    this.hapusSalinan();
    this.cvTerpasang = false;
    if (this.keadaan) this.siarkan((this.keadaan = null));
  }
}
