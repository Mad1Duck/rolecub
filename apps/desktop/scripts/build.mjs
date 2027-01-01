/** Membangun halaman web dan proses Electron ke dist/. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { build } from "esbuild";
import { zipSync } from "fflate";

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

// ekstensi untuk aplikasi Claude: berkas zip berisi jembatan.ts dan keterangannya
const { version } = JSON.parse(fs.readFileSync("package.json", "utf-8"));
await build({
  entryPoints: ["src/mcp/jembatan.ts"],
  outfile: "dist/jembatan.cjs",
  bundle: true,
  minify: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  define: { "process.env.ROLECUB_VERSI": JSON.stringify(version) },
  logLevel: "warning",
});
const keterangan = {
  manifest_version: "0.3",
  name: "rolecub",
  display_name: "Rolecub",
  version,
  description: "Menilai lowongan dan menyiapkan draf lamaran di Rolecub dengan CV-mu.",
  long_description: "Rolecub harus terbuka, dan Aplikasi Claude dinyalakan di panel CV. Lamarannya tetap kamu kirim sendiri.",
  author: { name: "Nawasena Labs" },
  homepage: "https://rolecub.nawasena-labs.com",
  privacy_policies: ["https://rolecub.nawasena-labs.com/privasi.html"],
  icon: "icon.png",
  server: { type: "node", entry_point: "server.cjs", mcp_config: { command: "node", args: ["${__dirname}/server.cjs"] } },
  tools_generated: true,
  compatibility: { platforms: ["win32"], runtimes: { node: ">=18.0.0" } },
};
fs.writeFileSync("dist/rolecub.mcpb", zipSync({ "manifest.json": Buffer.from(JSON.stringify(keterangan, null, 2)), "server.cjs": fs.readFileSync("dist/jembatan.cjs"), "icon.png": fs.readFileSync("build/icon.png") }));
