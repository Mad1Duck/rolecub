import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ambilPenanda, JEDA_CEK_MS, Pembaruan, type Pengunduh } from "../src/pembaruan";

function siapkan() {
  const penanda = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rolecub-")), "penanda");
  const pendengar: Record<string, (isi: any) => void> = {};
  const catatan = { cek: 0, pasang: [] as boolean[][], siaran: [] as unknown[] };
  const pengunduh: Pengunduh = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    disableWebInstaller: false,
    on: (nama: string, terima: (isi: any) => void) => (pendengar[nama] = terima),
    checkForUpdates: async () => void catatan.cek++,
    quitAndInstall: (...isi) => void catatan.pasang.push(isi),
  };
  return { penanda, pendengar, catatan, pengunduh, p: new Pembaruan({ pengunduh, penanda, siarkan: (s) => catatan.siaran.push(s) }) };
}

test("dicek berkala, dan galatnya tidak menghentikan pemeriksaan berikutnya", async () => {
  const { p, catatan, pengunduh, pendengar } = siapkan();
  assert.ok(pengunduh.autoDownload && pengunduh.autoInstallOnAppQuit);
  pengunduh.checkForUpdates = async () => (catatan.cek++, Promise.reject(new Error("tanpa internet")));
  const kini = Date.now();
  p.periksa(false, kini);
  p.periksa(false, kini + JEDA_CEK_MS - 1);
  assert.equal(catatan.cek, 1);
  pendengar.error!(new Error("x"));
  p.periksa(false, kini + JEDA_CEK_MS);
  assert.equal(catatan.cek, 2);
});

test("yang siap diumumkan, dan dipasang diam-diam hanya saat menganggur", () => {
  const { p, catatan, pendengar, penanda } = siapkan();
  p.pasang();
  p.periksa(true);
  assert.equal(catatan.pasang.length, 0);
  pendengar["update-downloaded"]!({ version: "9.9.9" });
  assert.deepEqual(catatan.siaran, [{ siap: "9.9.9" }]);
  p.periksa(false);
  assert.equal(catatan.pasang.length, 0);
  p.periksa(true);
  assert.deepEqual(catatan.pasang, [[true, true]]);
  assert.equal(ambilPenanda(penanda), true);
  assert.equal(ambilPenanda(penanda), false);
});

test("dipasang karena diminta: jendelanya muncul lagi", () => {
  const { p, catatan, pendengar, penanda } = siapkan();
  pendengar["update-downloaded"]!({ version: "9.9.9" });
  p.pasang();
  assert.equal(catatan.pasang.length, 1);
  assert.equal(ambilPenanda(penanda), false);
});
