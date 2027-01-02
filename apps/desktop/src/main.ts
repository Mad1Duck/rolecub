/** Proses utama Electron. Halamannya memanggil app.ts lewat app://rolecub, jadi tidak ada port yang dibuka. */
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, Notification, powerMonitor, protocol, safeStorage, session, shell, Tray, utilityProcess } from "electron";
import { autoUpdater } from "electron-updater";
import type { Lowongan, Pengguna } from "@rolecub/core";
import { Ai, type Brankas } from "./ai/ai";
import { Akun } from "./akun";
import { buatApp } from "./app";
import { bukaDb, type Db, setelan } from "./db";
import { FormulirJendela } from "./formulir-jendela";
import { Galat } from "./galat";
import { Gmail, type Klien } from "./gmail/gmail";
import { ambilBaru, isiKabar, notifikasi } from "./kabar-baru";
import { ClaudeDesktop, pilihPeluncur } from "./mcp/claude-desktop";
import { Mcp } from "./mcp/mcp";
import { ambilPenanda, Pembaruan } from "./pembaruan";
import { pindahkanToml } from "./radar/kriteria";
import type { PesanRadar } from "./radar/proses";
import { dengarServer, type Langsung } from "./langsung";
import { type Jalankan, Radar, type Sesudah, type Sumber } from "./radar/radar";
import { bawaData, Sinkron } from "./sinkron";

/** Alamat server akun, ditetapkan saat aplikasi dibangun (scripts/build.mjs). Kosong = tanpa akun. */
const SERVER = (process.env.ROLECUB_SERVER ?? process.env.ROLECUB_SERVER_BAWAAN ?? "").replace(/\/+$/, "");
const GOOGLE: Klien | null = JSON.parse(process.env.ROLECUB_GOOGLE_BAWAAN ?? "null");
const ASAL = "app://rolecub";
const PERIKSA_JADWAL = 5 * 60_000;
const WEB = path.join(__dirname, "web");
const IKON = path.join(__dirname, "ikon.png");
const JENIS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

// untuk mencoba aplikasi tanpa menyentuh data sungguhan
if (process.env.ROLECUB_DATA) app.setPath("userData", path.resolve(process.env.ROLECUB_DATA));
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

const brankas: Brankas = { kunci: (teks) => safeStorage.encryptStringAsync(teks), buka: async (isi) => (await safeStorage.decryptStringAsync(isi)).result };

const ambil = (folder: string): Jalankan => (hari, terima) => {
  const proses = utilityProcess.fork(path.join(__dirname, "radar.cjs"), [], { serviceName: "Rolecub - pengambil" });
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

/** Database yang belum ditutup, menurut foldernya. Satu folder bisa dua kali: penilaian dari sebelum keluar masih diselesaikan. */
const terbuka = new Map<Db, string>();
function tutupDb(db: Db) {
  if (terbuka.delete(db)) db.close();
}

/** Data dan pekerjaan milik satu akun, atau milik laptop ini kalau tanpa akun. */
function bukaProfil(akun: Akun, pembaruan: Pembaruan, siapa: Pengguna | null, siapkanJendela: () => Promise<void>, beriTahu: (isi: { title: string; body: string }) => void) {
  const pusat = app.getPath("userData");
  const folder = siapa ? folderAkun(siapa) : pusat;
  const berkas = path.join(folder, "rolecub.db");
  fs.mkdirSync(siapa ? folder : path.join(folder, "indeks"), { recursive: true });
  if (siapa && !fs.existsSync(berkas)) {
    const lokal = bukaDb(path.join(pusat, "rolecub.db"));
    if (!setelan.baca(lokal, "sudah_dibawa")) {
      bawaData(lokal, berkas);
      setelan.tulis(lokal, "sudah_dibawa", siapa.id);
    }
    lokal.close();
  }
  const db = bukaDb(berkas);
  terbuka.set(db, folder);
  if (!siapa) pindahkanToml(db, folder);

  let aktif = true;
  const siarkan = (saluran: string) => (data: unknown) => void (aktif && jendela?.webContents.send("siaran", saluran, data));
  const sesudah: Sesudah = (karena) => {
    let baru: Lowongan[] = [];
    try {
      baru = ambilBaru(db);
    } catch (error) {
      // daftarnya sendiri sudah tersimpan; jangan sampai pengambilannya dianggap gagal
      console.error("Lowongan baru tidak bisa dihitung:", error);
    }
    // yang sedang melihat Rolecub sudah melihat daftarnya berganti
    if (karena === "pengambilan" && baru.length && notifikasi.nyala(db) && !jendela?.isFocused()) beriTahu(isiKabar(baru));
  };
  let langsung: Langsung | undefined;
  let sumber: Sumber;
  if (siapa) {
    const sinkron = new Sinkron(db, akun.minta, siarkan("/radar"), Date.now, () => !!langsung?.tersambung(), undefined, sesudah);
    langsung = dengarServer(SERVER, () => akun.minta("GET", "/radar"), (status) => sinkron.dariServer(status));
    sumber = sinkron;
  } else sumber = new Radar(db, ambil(folder), siarkan("/radar"), undefined, sesudah);
  const ai = new Ai(db, brankas, siarkan("/ai"));
  const gmail = new Gmail({ klien: GOOGLE, db, brankas, bukaBrowser: (alamat) => shell.openExternal(alamat), siarkan: siarkan("/gmail") });
  const formulir = new FormulirJendela(db, ai, path.join(pusat, "cv-sementara"), () => jendela, siarkan("/lamar"));
  const ekstensi = path.join(pusat, "ekstensi-claude");
  // saat mencoba dengan ROLECUB_DATA, pengaturan Claude yang sungguhan tidak disentuh
  const [roaming, lokal] = process.env.ROLECUB_DATA ? [pusat, pusat] : [app.getPath("appData"), process.env.LOCALAPPDATA ?? path.join(app.getPath("home"), "AppData", "Local")];
  const claude = new ClaudeDesktop(roaming, lokal, () => pilihPeluncur(app.getPath("exe"), path.join(ekstensi, "jembatan.cjs"), pusat));
  const mcp = new Mcp({
    db,
    ai,
    sumber,
    data: pusat,
    // isi asar tidak bisa dibuka program lain, jadi ekstensinya disalin keluar
    pasangan() {
      const berkas = path.join(ekstensi, "Rolecub.mcpb");
      fs.mkdirSync(ekstensi, { recursive: true });
      fs.writeFileSync(berkas, fs.readFileSync(path.join(__dirname, "rolecub.mcpb")));
      // dijalankan langsung oleh Claude, tanpa ekstensi
      fs.writeFileSync(path.join(ekstensi, "jembatan.cjs"), fs.readFileSync(path.join(__dirname, "jembatan.cjs")));
      return berkas;
    },
    tampilkan: (berkas) => shell.showItemInFolder(berkas),
    claude,
    async bukaTautan(alamat) {
      if (!app.getApplicationNameForProtocol(alamat)) throw new Galat(409, "Aplikasi Claude belum terpasang di laptop ini. Unduh di claude.com/download.");
      await shell.openExternal(alamat);
    },
    formulir: { status: formulir.status, buka: async (id) => (await siapkanJendela(), formulir.buka(id)) },
  });
  return {
    siapa,
    db,
    sumber,
    gmail,
    formulir,
    server: buatApp({ db, sumber, ai, mcp, lamar: formulir, gmail, akun, pembaruan }),
    bangun: () => langsung?.sambungUlang(),
    sibuk() {
      const { membaca, menilai, menyusun, menyusul } = ai.status();
      const surat = gmail.status();
      return membaca || !!(menilai.length + menyusun.length + menyusul.length) || surat.memeriksa || surat.menunggu || !!formulir.status() || sumber.status().berjalan;
    },
    tutup() {
      mcp.tutup();
      formulir.tutup();
      langsung?.tutup();
      sumber.tutup();
      aktif = false;
      void Promise.allSettled([ai.tutup(), gmail.tutup()]).then(() => tutupDb(db));
    },
  };
}
const folderAkun = (siapa: Pengguna) => path.join(app.getPath("userData"), "akun", siapa.id);

function mulai() {
  const penanda = path.join(app.getPath("userData"), "habis-diperbarui");
  // yang dijalankan langsung dari foldernya, tanpa pemasang, tidak diperbarui
  const terpasang = app.isPackaged && fs.existsSync(path.join(path.dirname(app.getPath("exe")), `Uninstall ${app.name}.exe`));
  const pembaruan = new Pembaruan({ versi: app.getVersion(), pengunduh: terpasang ? autoUpdater : null, penanda, siarkan: (status) => jendela?.webContents.send("siaran", "/pembaruan", status) });
  const akun = new Akun({
    server: SERVER,
    berkas: path.join(app.getPath("userData"), "akun.json"),
    brankas,
    bukaBrowser: (alamat) => shell.openExternal(alamat),
    siarkan: (status) => jendela?.webContents.send("siaran", "/akun", status),
    ganti(siapa) {
      if (siapa) tampilkan();
      // masuk lagi ke akun yang sama: datanya tidak perlu dibuka ulang
      if (siapa?.id !== profil.siapa?.id) {
        profil.tutup();
        profil = bukaProfil(akun, pembaruan, siapa, siapkanJendela, beriTahu);
        susunMenu();
        // sesudah jawaban ke halaman yang lama terkirim
        setTimeout(() => jendela?.webContents.reload(), 100);
      }
      if (!siapa) profil.sumber.periksa();
      else if (!profil.sumber.status().berjalan) profil.sumber.mulai();
    },
    buang(siapa) {
      // akun berikutnya boleh membawa data laptop ini lagi
      if (setelan.baca(profil.db, "sudah_dibawa") === siapa.id) setelan.tulis(profil.db, "sudah_dibawa", null);
      // Windows tidak bisa menghapus berkas yang masih terbuka
      for (const [db, folder] of terbuka) if (folder === folderAkun(siapa)) tutupDb(db);
      fs.promises.rm(folderAkun(siapa), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((error) => console.error("Folder akun belum terhapus:", error));
    },
  });
  let profil = bukaProfil(akun, pembaruan, akun.akun(), siapkanJendela, beriTahu);

  protocol.handle("app", (request) => {
    const { host, pathname } = new URL(request.url);
    if (host !== "rolecub") return new Response(null, { status: 404 });
    return pathname.startsWith("/api/") ? profil.server.fetch(request) : halaman(request.url);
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

  // disimpan: notifikasi yang dibuang dari memori tidak bisa diklik lagi
  let kabar: Notification | undefined;
  function beriTahu(isi: { title: string; body: string }) {
    if (!Notification.isSupported()) return;
    kabar = new Notification({ ...isi, icon: IKON });
    kabar.on("click", tampilkan);
    kabar.show();
  }

  /** Halaman yang baru dimuat menutup formulir, jadi ditunggu sampai selesai. */
  async function siapkanJendela() {
    tampilkan();
    const { webContents } = jendela!;
    if (webContents.isLoading()) await new Promise<void>((selesai) => webContents.once("did-stop-loading", selesai));
  }

  function bukaJendela() {
    const baru = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 520, show: false, backgroundColor: "#ffffff", icon: IKON, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    jendela = baru;
    baru.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) void shell.openExternal(url).catch(() => dialog.showErrorBox("Tautan tidak bisa dibuka", url));
      return { action: "deny" };
    });
    baru.webContents.on("will-navigate", (event) => event.url.startsWith(`${ASAL}/`) || event.preventDefault());
    // halaman dimuat ulang: formulir yang masih menutupi tidak lagi punya bilah yang cocok
    baru.webContents.on("did-start-navigation", (event) => event.isMainFrame && !event.isSameDocument && profil.formulir.tutup());
    baru.on("resize", () => profil.formulir.atur());
    baru.once("ready-to-show", () => baru.show());
    baru.on("close", (event) => {
      if (keluar) return profil.formulir.tutup();
      // tetap menyala di baki, supaya lowongannya terus diperbarui
      event.preventDefault();
      baru.hide();
      if (!setelan.baca(profil.db, "sudah_diberi_tahu_baki")) {
        setelan.tulis(profil.db, "sudah_diberi_tahu_baki", "ya");
        baki?.displayBalloon({ title: "Rolecub tetap menyala", content: "Lowongan tetap diperbarui setiap hari. Untuk menutupnya, klik kanan ikon ini lalu pilih Keluar." });
      }
    });
    baru.on("closed", () => (jendela = undefined));
    void baru.loadURL(`${ASAL}/`);
  }

  baki = new Tray(IKON);
  baki.setToolTip("Rolecub");
  const susunMenu = () =>
    baki!.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Buka Rolecub", click: tampilkan },
        { label: "Nyalakan saat masuk Windows", type: "checkbox", checked: app.getLoginItemSettings({ args: ["--tersembunyi"] }).openAtLogin, enabled: app.isPackaged, click: ({ checked }) => app.setLoginItemSettings({ openAtLogin: checked, args: ["--tersembunyi"] }) },
        { label: "Beri tahu lowongan baru", type: "checkbox", checked: notifikasi.nyala(profil.db), click: ({ checked }) => notifikasi.atur(profil.db, checked) },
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
    akun.berhenti();
    profil.tutup();
  });

  if (!ambilPenanda(penanda) && !process.argv.includes("--tersembunyi")) bukaJendela();
  const periksa = () => {
    profil.sumber.periksa();
    profil.gmail.periksa();
    pembaruan.periksa(!jendela?.isVisible() && !akun.status().menunggu && !profil.sibuk());
  };
  periksa();
  setInterval(periksa, PERIKSA_JADWAL);
  powerMonitor.on("resume", () => (profil.bangun(), periksa()));
}

// dua aplikasi yang menulis data yang sama bisa saling menimpa
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => {});
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  // sama dengan appId di package.json; tanpa ini Windows tidak menampilkan notifikasinya
  app.setAppUserModelId(app.isPackaged ? "app.rolecub.desktop" : process.execPath);
  app.whenReady().then(mulai).catch((error: Error) => {
    dialog.showErrorBox("Rolecub tidak bisa dibuka", error.message);
    keluar = true;
    app.quit();
  });
}
