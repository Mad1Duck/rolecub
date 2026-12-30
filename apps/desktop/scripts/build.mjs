/** Membangun halaman web dan proses Electron ke dist/. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { build } from "esbuild";

// alamat server akun, dari .env di folder ini (lihat .env.example) atau dari terminal. Kosong = aplikasi tanpa akun.
if (fs.existsSync(".env")) process.loadEnvFile(".env");
const server = process.env.ROLECUB_SERVER ?? "";
if (server && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|$))/.test(server)) throw new Error("ROLECUB_SERVER harus https, kecuali localhost");

// identitas Rolecub di Google: JSON dari OAuth client jenis Desktop app, disimpan di folder ini dan tidak ikut ke git
const berkas = fs.readdirSync(".").filter((f) => /^client_secret.*\.json$/.test(f));
if (berkas.length > 1) throw new Error(`Sisakan satu berkas saja: ${berkas.join(", ")}`);
const client = berkas[0] && JSON.parse(fs.readFileSync(berkas[0], "utf-8")).installed;
if (berkas[0] && !(client?.client_id?.endsWith(".apps.googleusercontent.com") && client.client_secret)) throw new Error(`${berkas[0]} bukan dari OAuth client jenis Desktop app`);
if (!client) console.warn("Tanpa client_secret*.json: Gmail tidak bisa disambungkan di aplikasi ini.");

fs.rmSync("dist", { recursive: true, force: true });
execFileSync("bun", ["x", "vite", "build", "--logLevel", "warn", "--outDir", "../desktop/dist/web", "--emptyOutDir"], { cwd: "../web", stdio: "inherit" });
await build({
  entryPoints: { main: "src/main.ts", preload: "src/preload.ts", radar: "src/radar/proses.ts" },
  bundle: true,
  minify: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  external: ["electron"],
  define: {
    "process.env.ROLECUB_SERVER_BAWAAN": JSON.stringify(server),
    "process.env.ROLECUB_GOOGLE_BAWAAN": JSON.stringify(JSON.stringify(client ? { id: client.client_id, rahasia: client.client_secret } : null)),
  },
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  logLevel: "warning",
});
fs.copyFileSync("build/icon.png", "dist/ikon.png");
