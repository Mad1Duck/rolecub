/** Mendaftarkan jembatan.cjs di pengaturan aplikasi Claude. Hanya bagian `mcpServers.rolecub` yang disentuh. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const NAMA = "claude_desktop_config.json";
export type Peluncur = { command: string; args: string[]; env: Record<string, string> };
type Pengaturan = { mcpServers?: Record<string, unknown> };

/** Versi biasa di Roaming; versi Store punya folder sendiri di Packages. */
function folder(roaming: string, lokal: string) {
  const paket = path.join(lokal, "Packages");
  const toko = fs.existsSync(paket) ? fs.readdirSync(paket).filter((n) => /^Claude_\w+$/.test(n)).map((n) => path.join(paket, n, "LocalCache", "Roaming", "Claude")) : [];
  return [path.join(roaming, "Claude"), ...toko].filter((f) => fs.existsSync(f));
}

function baca(berkas: string): { teks: string | null; isi: Pengaturan } {
  if (!fs.existsSync(berkas)) return { teks: null, isi: {} };
  const teks = fs.readFileSync(berkas, "utf-8").replace(/^\uFEFF/, "");
  const isi = teks.trim() ? JSON.parse(teks) : {};
  const objek = (x: unknown) => typeof x === "object" && x !== null && !Array.isArray(x);
  // bentuk yang tidak dikenal tidak diubah
  if (!objek(isi) || (isi.mcpServers !== undefined && !objek(isi.mcpServers))) throw new Error(`${berkas} tidak dikenali`);
  return { teks, isi };
}

function tulis(berkas: string, isi: Pengaturan) {
  const sementara = `${berkas}.rolecub-baru`;
  fs.writeFileSync(sementara, `${JSON.stringify(isi, null, 2)}\n`);
  fs.renameSync(sementara, berkas);
}

export class ClaudeDesktop {
  constructor(private roaming: string, private lokal: string, private peluncur: () => Peluncur) {}

  /** false = aplikasi Claude tidak ditemukan atau pengaturannya tidak bisa diubah. */
  daftarkan(): boolean {
    try {
      const semua = folder(this.roaming, this.lokal).map((f) => path.join(f, NAMA));
      // semuanya dibaca dulu, jadi tidak ada yang berubah separuh kalau salah satunya rusak
      const lama = semua.map((berkas) => ({ berkas, ...baca(berkas) }));
      if (!lama.length) return false;
      const rolecub = this.peluncur();
      for (const { berkas, teks, isi } of lama) {
        if (JSON.stringify(isi.mcpServers?.rolecub) === JSON.stringify(rolecub)) continue;
        const cadangan = `${berkas}.sebelum-rolecub`;
        if (teks !== null && !fs.existsSync(cadangan)) fs.writeFileSync(cadangan, teks);
        tulis(berkas, { ...isi, mcpServers: { ...isi.mcpServers, rolecub } });
      }
      return true;
    } catch (error) {
      console.error("Pengaturan Claude:", error);
      return false;
    }
  }

  hapus() {
    for (const f of folder(this.roaming, this.lokal)) {
      const berkas = path.join(f, NAMA);
      try {
        const { isi } = baca(berkas);
        if (!isi.mcpServers?.rolecub) continue;
        const { rolecub: _, ...lain } = isi.mcpServers;
        const { mcpServers: __, ...sisa } = isi;
        tulis(berkas, Object.keys(lain).length ? { ...isi, mcpServers: lain } : sisa);
      } catch (error) {
        console.error("Pengaturan Claude:", error);
      }
    }
  }
}

/** Node.js yang terpasang didahulukan: kalau memakai Rolecub.exe, sambungannya terputus tiap kali Rolecub diperbarui. */
export function pilihPeluncur(exe: string, jembatan: string, data: string, jalur = process.env.PATH ?? ""): Peluncur {
  const node = jalur.split(path.delimiter).filter(path.isAbsolute).map((d) => path.join(d, "node.exe")).find((f) => {
    try {
      return fs.existsSync(f) && Number(execFileSync(f, ["-p", "process.versions.node.split('.')[0]"], { encoding: "utf-8", timeout: 5000, windowsHide: true })) >= 18;
    } catch {
      return false;
    }
  });
  const env = { ROLECUB_DATA: data };
  return node ? { command: node, args: [jembatan], env } : { command: exe, args: [jembatan], env: { ...env, ELECTRON_RUN_AS_NODE: "1" } };
}
