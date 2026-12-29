/** Membangun halaman web dan proses Electron ke dist/. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { build } from "esbuild";

fs.rmSync("dist", { recursive: true, force: true });
execFileSync("bun", ["x", "vite", "build", "--logLevel", "warn", "--outDir", "../desktop/dist/web", "--emptyOutDir"], { cwd: "../web", stdio: "inherit" });
await build({
  entryPoints: { main: "src/main.ts", preload: "src/preload.ts", radar: "src/radar/proses.ts" },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  external: ["electron"],
  loader: { ".toml": "text" },
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  logLevel: "warning",
});
fs.copyFileSync("build/icon.png", "dist/ikon.png");
