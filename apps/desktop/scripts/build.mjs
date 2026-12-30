/** Membangun halaman web dan proses Electron ke dist/. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { build } from "esbuild";

// alamat server akun, misalnya LOKER_SERVER=https://loker.example.com. Kosong = aplikasi tanpa akun.
const server = process.env.LOKER_SERVER ?? "";
if (server && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|$))/.test(server)) throw new Error("LOKER_SERVER harus https, kecuali localhost");

fs.rmSync("dist", { recursive: true, force: true });
execFileSync("bun", ["x", "vite", "build", "--logLevel", "warn", "--outDir", "../desktop/dist/web", "--emptyOutDir"], { cwd: "../web", stdio: "inherit" });
await build({
  entryPoints: { main: "src/main.ts", preload: "src/preload.ts", radar: "src/radar/proses.ts" },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  external: ["electron"],
  define: { "process.env.LOKER_SERVER_BAWAAN": JSON.stringify(server) },
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  logLevel: "warning",
});
fs.copyFileSync("build/icon.png", "dist/ikon.png");
