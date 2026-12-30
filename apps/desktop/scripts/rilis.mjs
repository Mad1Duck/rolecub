/** Membangun pemasang lalu mengunggahnya ke GitHub Releases. Aplikasi yang terpasang memperbarui dirinya dari sana. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const jalankan = (perintah, ...isi) => execFileSync(perintah, isi, { stdio: "inherit" });
const baca = (perintah, ...isi) => execFileSync(perintah, isi, { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const { version, build } = JSON.parse(fs.readFileSync("package.json", "utf-8"));
const repo = `${build.publish.owner}/${build.publish.repo}`;
const tag = `v${version}`;
const berhenti = (pesan) => (console.error(pesan), process.exit(1));

if (baca("git", "status", "--porcelain")) berhenti("Masih ada perubahan yang belum di-commit.");
const commit = baca("git", "rev-parse", "HEAD");
if (baca("git", "rev-parse", "@{u}") !== commit) berhenti("Commit terakhir belum di-push.");
if (JSON.parse(baca("gh", "release", "list", "-R", repo, "--limit", "100", "--json", "tagName")).some((r) => r.tagName === tag)) berhenti(`${tag} sudah dirilis. Naikkan "version" di package.json.`);

jalankan("bun", "run", "dist");
const isi = fs.readFileSync("dist/main.cjs", "utf-8");
if (!isi.includes("apps.googleusercontent.com")) berhenti("client_secret*.json belum ada, jadi Gmail tidak bisa disambungkan.");
if (!/ROLECUB_SERVER\s*\?\?\s*["'`]https:\/\//.test(isi)) berhenti("ROLECUB_SERVER di .env belum berisi alamat production (https).");

// latest.yml = versi terbaru dan sidiknya; blockmap = supaya yang diunduh hanya bagian yang berubah
const berkas = ["Rolecub-Setup.exe", "Rolecub-Setup.exe.blockmap", "latest.yml"].map((nama) => `release/${nama}`);
// draf dulu: pengguna baru melihatnya sesudah ketiganya lengkap
jalankan("gh", "release", "create", tag, ...berkas, "-R", repo, "--target", commit, "--title", `Rolecub ${version}`, "--notes-file", "catatan-rilis.md", "--draft");
jalankan("gh", "release", "edit", tag, "-R", repo, "--draft=false", "--latest");
console.log(`https://github.com/${repo}/releases/tag/${tag}`);
