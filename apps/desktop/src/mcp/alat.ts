/** Daftar alat untuk aplikasi Claude. Dipakai jembatan.ts untuk memperkenalkannya dan mcp.ts untuk memeriksa isiannya. Tidak ada alat untuk mengirim lamaran atau email; formulir hanya dibukakan. */
import { TAHAP, TEKS_CV_MAKS } from "@rolecub/core";
import { kriteriaSchema } from "@rolecub/core/kriteria";
import { z } from "zod";
import { BACA, DASAR, DRAF, drafSchema, kontakSchema, NILAI, nilaiSchema, USULAN } from "../ai/aturan";

const versi = z.string().describe("versi_cv dari baca_cv");

export const SKEMA = {
  baca_cv: z.object({}),
  simpan_isi_cv: z.object({ versi_cv: versi, teks: z.string().trim().min(1).max(TEKS_CV_MAKS), kontak: kontakSchema }),
  daftar_lowongan: z.object({
    saringan: z.enum(["diminta", "belum_dinilai", "sudah_dinilai", "disimpan", "semua"]).default("belum_dinilai").describe("diminta = yang dipilih pengguna lewat tombol di Rolecub dan belum dinilai; sudah_dinilai = skor tertinggi dulu, yang sudah dilamar tidak ikut; disimpan = yang diberi bintang oleh pengguna"),
    cari: z.string().max(100).default("").describe("Kata di judul, perusahaan, atau lokasi"),
    jumlah: z.number().int().min(1).max(50).default(20),
  }),
  baca_lowongan: z.object({ id: z.array(z.string()).min(1).max(5) }),
  simpan_nilai: z.object({ versi_cv: versi, nilai: z.array(nilaiSchema.extend({ id: z.string() })).min(1).max(20) }),
  simpan_draf: z.object({ versi_cv: versi, id: z.string(), ...drafSchema.shape, ganti: z.boolean().default(false).describe("true hanya kalau pengguna setuju draf yang sudah ada diganti") }),
  simpan_surat: z.object({ id: z.string(), surat: z.string().trim().min(1).max(20_000) }),
  atur_tahap: z.object({ perubahan: z.array(z.object({ id: z.string(), tahap: z.enum(TAHAP).exclude(["dilewati"]) })).min(1).max(20) }),
  ambil_lowongan: z.object({}),
  buka_formulir: z.object({ id: z.string() }),
  baca_kriteria: z.object({}),
  usulkan_kriteria: z.object({ versi_kriteria: z.string().describe("versi_kriteria dari baca_kriteria"), ...kriteriaSchema.shape, alasan: z.array(z.string().trim().min(1).max(300)).min(1).max(5) }),
};
export type NamaAlat = keyof typeof SKEMA;

const KETERANGAN: Record<NamaAlat, { judul: string; isi: string }> = {
  baca_cv: { judul: "Baca CV", isi: "Membaca CV pengguna dan info tambahannya. Panggil sebelum menilai atau menulis; versi_cv-nya diminta saat menyimpan." },
  simpan_isi_cv: { judul: "Simpan isi CV", isi: `Menyimpan CV yang sudah dirapikan. Hanya dipakai kalau baca_cv memintanya.\n\n${BACA}` },
  daftar_lowongan: { judul: "Daftar lowongan", isi: "Daftar lowongan di Rolecub beserta id-nya, terbaru dulu kecuali disebut lain. Yang disisihkan pengguna tidak ikut." },
  baca_lowongan: { judul: "Baca lowongan", isi: "Membaca isi lowongan, pertanyaan formulirnya, serta nilai dan draf yang sudah ada. Paling banyak 5 sekaligus." },
  simpan_nilai: { judul: "Simpan nilai", isi: `Menyimpan nilai kecocokan ke Rolecub. Baca CV dan isi tiap lowongannya dulu, dan nilai satu per satu.\n\n${NILAI}` },
  simpan_draf: { judul: "Simpan draf lamaran", isi: `Menyimpan draf lamaran ke Rolecub. Lamarannya tidak dikirim.\n\n${DRAF}` },
  simpan_surat: { judul: "Ganti surat lamaran", isi: "Mengganti surat lamaran di draf yang sudah ada, tanpa mengubah jawaban formulirnya. Hanya kalau pengguna meminta suratnya diubah. Surat yang sekarang ada di <draf> dari baca_lowongan; jangan menambah fakta baru tentang pelamar." },
  atur_tahap: { judul: "Beri bintang atau ubah tahap", isi: "Mengubah tahap lowongan. disimpan = diberi bintang. Tahap lain hanya kalau pengguna sendiri menyatakan lamarannya sudah terkirim atau ada kabar; jangan menyimpulkannya dari isi lowongan. Bintang dan lamaran tidak bisa dihapus dari sini." },
  ambil_lowongan: { judul: "Ambil lowongan terbaru", isi: "Memperbarui daftar lowongan di Rolecub dan menunggu sampai selesai, paling lama 45 detik. Cukup sekali per percakapan." },
  buka_formulir: { judul: "Buka formulir lamaran", isi: "Membuka formulir lamaran di jendela Rolecub, mengisi kolom yang dikenali dari draf yang tersimpan, dan memasang CV. Tidak mengirimnya: pengguna memeriksa lalu menekan Kirim. Hanya satu formulir sekaligus, dan hanya kalau pengguna meminta. Simpan drafnya dulu dengan simpan_draf." },
  baca_kriteria: { judul: "Baca kriteria", isi: "Membaca kriteria pencarian pengguna beserta contoh lowongan berskor tinggi, berskor rendah, yang belum dinilai, dan yang disisihkan pengguna karena tidak tertarik. Panggil sebelum usulkan_kriteria." },
  usulkan_kriteria: { judul: "Usulkan kriteria", isi: `Menitipkan usulan perubahan kriteria di Rolecub. Belum berlaku sampai pengguna menyetujuinya di sana, dan usulan sebelumnya diganti. Hanya kalau pengguna meminta. Baca CV dan kriterianya dulu.\n\n${USULAN}` },
};

export const PETUNJUK = `Rolecub adalah aplikasi pencari kerja di laptop pengguna.

${DASAR}

Urutannya: baca_cv, daftar_lowongan, baca_lowongan, lalu simpan_nilai atau simpan_draf. buka_formulir dipakai sesudah drafnya tersimpan. Kalau diminta menilai banyak lowongan, kerjakan per 5 sampai habis. Lamaran selalu dikirim sendiri oleh pengguna dari Rolecub.`;

export const daftarAlat = () =>
  (Object.keys(SKEMA) as NamaAlat[]).map((name) => {
    const { $schema: _, ...inputSchema } = z.toJSONSchema(SKEMA[name], { io: "input" });
    const baca = name.startsWith("baca") || name.startsWith("daftar");
    return { name, title: KETERANGAN[name].judul, description: KETERANGAN[name].isi, inputSchema, annotations: { title: KETERANGAN[name].judul, readOnlyHint: baca, destructiveHint: false, openWorldHint: name === "buka_formulir" || name === "ambil_lowongan" } };
  });
