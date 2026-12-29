/** Proses utama Electron. Halamannya memanggil app.ts lewat app://loker, jadi tidak ada port yang dibuka. */
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, powerMonitor, protocol, safeStorage, session, shell, Tray, utilityProcess } from "electron";
import kriteriaAwal from "../../radar/loker.toml";
import { Ai } from "./ai/ai";
import { buatApp } from "./app";
import { bukaDb, setelan } from "./db";
import { FormulirJendela } from "./formulir-jendela";
import type { PesanRadar } from "./radar/proses";
import { Radar } from "./radar/radar";

const ASAL = "app://loker";
const PERIKSA_JADWAL = 5 * 60_000;
const WEB = path.join(__dirname, "web");
const IKON = path.join(__dirname, "ikon.png");
const JENIS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

// untuk mencoba aplikasi tanpa menyentuh data sungguhan
if (process.env.LOKER_DATA) app.setPath("userData", path.resolve(process.env.LOKER_DATA));
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let jendela: BrowserWindow | undefined;
let baki: Tray | undefined;
let keluar = false;

function halaman(alamat: string) {
  const nama = decodeURIComponent(new URL(alamat).pathname);
  const berkas = path.join(WEB, nama === "/" ? "index.html" : nama);
  if (!berkas.startsWith(WEB + path.sep) || !fs.existsSync(berkas)) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(berkas)), { headers: { "content-type": JENIS[path.extname(berkas)] ?? "application/octet-stream", "content-security-policy": CSP } });
}

function mulai() {
  const folder = app.getPath("userData");
  const berkasKriteria = path.join(folder, "loker.toml");
  fs.mkdirSync(path.join(folder, "indeks"), { recursive: true });
  if (!fs.existsSync(berkasKriteria)) fs.writeFileSync(berkasKriteria, kriteriaAwal.replace(/^# Pengaturan.*$/m, "# Kriteria pencarian Loker Radar. Ubah lalu simpan; dipakai pada pengambilan berikutnya."));

  const db = bukaDb(path.join(folder, "loker.db"));
  const siarkan = (saluran: string) => (data: unknown) => jendela?.webContents.send("siaran", saluran, data);

  const ambil = (hari: string, terima: (pesan: PesanRadar) => void) => {
    const proses = utilityProcess.fork(path.join(__dirname, "radar.cjs"), [], { serviceName: "Loker Radar - pengambil" });
    let selesai = false;
    proses.on("message", (pesan: PesanRadar) => {
      terima(pesan);
      if ("selesai" in pesan || "gagal" in pesan) {
        selesai = true;
        proses.kill();
      }
    });
    proses.on("exit", () => selesai || terima({ gagal: "Pengambilan berhenti mendadak." }));
    proses.postMessage({ folder, hari });
    return () => {
      selesai = true;
      proses.kill();
    };
  };
  const radar = new Radar(db, ambil, siarkan("/radar"));
  const ai = new Ai(db, { kunci: (teks) => safeStorage.encryptStringAsync(teks), buka: async (isi) => (await safeStorage.decryptStringAsync(isi)).result }, siarkan("/ai"));
  const formulir = new FormulirJendela(db, ai, path.join(folder, "cv-sementara"), () => jendela, siarkan("/lamar"));
  const bukaKriteria = () => void shell.openPath(berkasKriteria).then((gagal) => gagal && shell.showItemInFolder(berkasKriteria));

  const server = buatApp({ db, radar, ai, lamar: formulir, bukaKriteria });
  protocol.handle("app", (request) => {
    const { host, pathname } = new URL(request.url);
    if (host !== "loker") return new Response(null, { status: 404 });
    return pathname.startsWith("/api/") ? server.fetch(request) : halaman(request.url);
  });
  session.defaultSession.setPermissionRequestHandler((_isi, izin, jawab) => jawab(izin === "clipboard-sanitized-write"));

  const tampilkan = () => {
    if (!jendela) bukaJendela();
    else {
      if (jendela.isMinimized()) jendela.restore();
      jendela.show();
      jendela.focus();
    }
  };

  function bukaJendela() {
    const baru = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 520, show: false, backgroundColor: "#ffffff", icon: IKON, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    jendela = baru;
    baru.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) void shell.openExternal(url).catch(() => dialog.showErrorBox("Tautan tidak bisa dibuka", url));
      return { action: "deny" };
    });
    baru.webContents.on("will-navigate", (event) => event.url.startsWith(`${ASAL}/`) || event.preventDefault());
    // halaman dimuat ulang: formulir yang masih menutupi tidak lagi punya bilah yang cocok
    baru.webContents.on("did-start-navigation", (event) => event.isMainFrame && !event.isSameDocument && formulir.tutup());
    baru.on("resize", () => formulir.atur());
    baru.once("ready-to-show", () => baru.show());
    baru.on("close", (event) => {
      if (keluar) return formulir.tutup();
      // tetap menyala di baki, supaya jadwal pukul 06.00 jalan
      event.preventDefault();
      baru.hide();
      if (!setelan.baca(db, "sudah_diberi_tahu_baki")) {
        setelan.tulis(db, "sudah_diberi_tahu_baki", "ya");
        baki?.displayBalloon({ title: "Loker Radar tetap menyala", content: "Lowongan diambil tiap pukul 06.00. Untuk menutupnya, klik kanan ikon ini lalu pilih Keluar." });
      }
    });
    baru.on("closed", () => (jendela = undefined));
    void baru.loadURL(`${ASAL}/`);
  }

  baki = new Tray(IKON);
  baki.setToolTip("Loker Radar");
  const susunMenu = () =>
    baki!.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Buka Loker Radar", click: tampilkan },
        { label: "Ubah kriteria pencarian", click: bukaKriteria },
        { label: "Nyalakan saat masuk Windows", type: "checkbox", checked: app.getLoginItemSettings({ args: ["--tersembunyi"] }).openAtLogin, enabled: app.isPackaged, click: ({ checked }) => app.setLoginItemSettings({ openAtLogin: checked, args: ["--tersembunyi"] }) },
        { type: "separator" },
        { label: "Keluar", click: () => app.quit() },
      ]),
    );
  susunMenu();
  baki.on("click", tampilkan);
  app.on("second-instance", tampilkan);
  app.on("activate", tampilkan);
  app.on("before-quit", () => {
    keluar = true;
    radar.tutup();
    formulir.tutup();
  });

  if (!process.argv.includes("--tersembunyi")) bukaJendela();
  radar.periksa();
  setInterval(() => radar.periksa(), PERIKSA_JADWAL);
  powerMonitor.on("resume", () => radar.periksa());
}

// dua aplikasi yang menulis data yang sama bisa saling menimpa
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => {});
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  app.whenReady().then(mulai).catch((error: Error) => {
    dialog.showErrorBox("Loker Radar tidak bisa dibuka", error.message);
    keluar = true;
    app.quit();
  });
}
