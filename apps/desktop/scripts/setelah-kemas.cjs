/** Dijalankan electron-builder sesudah berkas Electron disalin. Membuang yang hanya untuk WebGPU (dxcompiler) dan Vulkan; di Windows, Chromium menggambar lewat Direct3D. */
const fs = require("node:fs");
const path = require("node:path");
const DIBUANG = ["dxcompiler.dll", "vk_swiftshader.dll", "vk_swiftshader_icd.json", "vulkan-1.dll"];
exports.default = ({ appOutDir }) => DIBUANG.forEach((nama) => fs.rmSync(path.join(appOutDir, nama), { force: true }));
