// Mengumpulkan lisensi pustaka yang ikut di aplikasi ke dist/licenses.txt. Alat bangun tidak ikut dibagikan, jadi dilewati.
import fs from "node:fs";
import path from "node:path";

const TOOLS = /^(@types\/|@tailwindcss\/vite$|@vitejs\/|electron$|electron-builder$|esbuild$|tsx$|typescript$|vite$)/;
const read = (folder) => JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf-8"));

/** Seperti cara Node mencari paket: dari folder terdekat ke atas. */
function locate(name, from) {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const found = path.join(folder, "node_modules", name);
    if (fs.existsSync(path.join(found, "package.json"))) return found;
    if (folder === path.dirname(folder)) return undefined;
  }
}

const root = process.cwd();
const web = path.resolve("../web");
const dari = (folder, kunci) => Object.keys(read(folder)[kunci] ?? {}).filter((name) => !TOOLS.test(name)).map((name) => [name, folder]);
const queue = [...dari(root, "devDependencies"), ...dari(web, "dependencies"), ["tailwindcss", web]];
const seen = new Map();
const missing = [];
while (queue.length) {
  const [name, from] = queue.pop();
  const folder = locate(name, from);
  if (!folder || seen.has(folder) || name.startsWith("@types/")) continue;
  const info = read(folder);
  const file = fs.readdirSync(folder).find((item) => /^(licen[cs]e|copying)/i.test(item));
  if (!file && !name.startsWith("@rolecub/")) missing.push(info.name);
  const license = typeof info.license === "string" ? info.license : info.license?.type ?? "tidak disebutkan";
  const author = typeof info.author === "string" ? info.author : info.author?.name ?? "";
  // paket milik repo ini sendiri tidak perlu dicantumkan, tetapi pustakanya ikut
  if (!name.startsWith("@rolecub/")) seen.set(folder, `${info.name} ${info.version} (${license})\n\n${file ? fs.readFileSync(path.join(folder, file), "utf-8").trim() : `Paketnya tidak menyertakan teks lisensi. ${author}`.trim()}`);
  queue.push(...Object.keys(info.dependencies ?? {}).map((next) => [next, folder]));
}
fs.writeFileSync("dist/licenses.txt", `Rolecub memakai pustaka berikut.\n\n${[...seen.values()].sort().join(`\n\n${"-".repeat(70)}\n\n`)}\n`);
console.log(`${seen.size} lisensi${missing.length ? `; tanpa berkas lisensi: ${missing.join(", ")}` : ""}`);
