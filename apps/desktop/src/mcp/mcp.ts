/** Sambungan dengan aplikasi Claude, memakai langganan bulanan pengguna. Mati sampai dinyalakan, dan hanya bisa dihubungi dari laptop ini lewat named pipe bertoken. */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { MINTA_MAKS } from "@rolecub/core";
import type { GayaSurat, Lowongan, MintaClaude, Pertanyaan, StatusLamar } from "@rolecub/core";
import type { z } from "zod";
import type { Ai } from "../ai/ai";
import { bacaFormulir } from "../ai/formulir";
import { type Db, setelan } from "../db";
import { Galat } from "../galat";
import { daftar, daftarAktif, detail, simpanLamaran } from "../lowongan";
import { bacaKriteria } from "../radar/kriteria";
import type { Sumber } from "../radar/radar";
import { SKOR_LAYAK, titipUsulan, versiKriteria } from "../usulan";
import type { ClaudeDesktop } from "./claude-desktop";
import { daftarAlat, type NamaAlat, SKEMA } from "./alat";
import { BERKAS_JALUR, type Jalur, type Jawaban, type Permintaan } from "./jalur";
import { teksPdf } from "./pdf";

const MAKS = 1024 * 1024;
/** Lebih pendek dari batas di jembatan.ts. */
const TUNGGU = 45_000;
/** Rutinitas harian: yang dinilai, lalu yang dibintangi dan dibuatkan draf. */
const RUTIN = { nilai: MINTA_MAKS, bintang: 3, skor: SKOR_LAYAK };
/** Contoh lowongan per kelompok di baca_kriteria. */
const CONTOH = 30;
const GAYA: Record<GayaSurat, string> = {
  singkat: "jadi lebih singkat, sekitar 100 kata",
  formal: "jadi lebih formal",
  terjemah: "ke bahasa Inggris, atau ke bahasa Indonesia kalau suratnya sudah berbahasa Inggris",
};
type Isi<N extends NamaAlat> = z.infer<(typeof SKEMA)[N]>;
type Pilihan = {
  db: Db;
  ai: Ai;
  sumber: Pick<Sumber, "status" | "mulai" | "lamaranBerubah">;
  data: string;
  /** Menyalin ekstensi dan jembatannya keluar dari aplikasi. */
  pasangan: () => string;
  tampilkan: (berkas: string) => void;
  claude: Pick<ClaudeDesktop, "daftarkan" | "hapus">;
  /** Membuka tautan claude://. */
  bukaTautan: (alamat: string) => Promise<void>;
  formulir: { status: () => StatusLamar; buka: (id: string) => Promise<void> };
};

export class Mcp {
  private server?: net.Server;
  private soket = new Set<net.Socket>();
  /** Formulir yang sudah dibaca Claude, supaya nomor jawabannya cocok dengan yang disimpan. */
  private formulir = new Map<string, Pertanyaan[] | null>();
  private rutin = { dinilai: new Set<string>(), dibintangi: new Set<string>(), draf: new Set<string>() };

  constructor(private p: Pilihan) {
    if (!setelan.baca(p.db, "mcp")) return;
    this.mulai();
    // diperbarui kalau letak aplikasinya berubah atau Claude menulis ulang pengaturannya
    if (setelan.baca(p.db, "mcp_otomatis")) this.daftarkan();
  }

  atur(aktif: boolean) {
    setelan.tulis(this.p.db, "mcp", aktif ? "ya" : null);
    if (aktif && !this.server) this.mulai();
    if (aktif) this.daftarkan();
    else {
      this.tutup();
      if (setelan.baca(this.p.db, "mcp_otomatis")) this.p.claude.hapus();
      Object.assign(this.p.ai.sambungan, { terdaftar: false, diminta: [], rutin: null });
    }
    setelan.tulis(this.p.db, "mcp_otomatis", this.p.ai.sambungan.terdaftar ? "ya" : null);
    return this.p.ai.kabari();
  }

  pilihJalur(utama: boolean) {
    setelan.tulis(this.p.db, "mcp_utama", utama ? "ya" : null);
    return this.p.ai.kabari();
  }

  /** Membuka percakapan baru di Claude dengan perintah yang sudah terisi; pengguna yang menekan Enter. */
  async minta(isi: MintaClaude) {
    if (!this.server) throw new Galat(409, "Nyalakan dulu sambungan dengan aplikasi Claude di panel CV");
    if (!this.p.ai.cv()) throw new Galat(409, "Unggah CV dulu");
    const lowongan = isi.jenis === "nilai" ? [...new Set(isi.lowongan)] : [];
    for (const id of "id" in isi ? [isi.id] : lowongan) detail(this.p.db, id);
    if (isi.jenis === "kriteria") {
      if (!bacaKriteria(this.p.db)) throw new Galat(409, "Isi kriteria pencarian dulu");
      if (!daftar(this.p.db).some((l) => l.kecocokan && !l.kecocokan.usang)) throw new Galat(409, "Nilai dulu beberapa lowongan, supaya usulannya punya dasar");
    }
    await this.p.bukaTautan(`claude://claude.ai/new?q=${encodeURIComponent(this.perintah(isi))}`);
    if (isi.jenis === "nilai" || isi.jenis === "rutin") {
      this.rutin = { dinilai: new Set(), dibintangi: new Set(), draf: new Set() };
      Object.assign(this.p.ai.sambungan, { diminta: lowongan, rutin: isi.jenis === "rutin" ? { dinilai: 0, dibintangi: 0, draf: 0 } : null });
    }
    return this.p.ai.kabari();
  }

  batal() {
    Object.assign(this.p.ai.sambungan, { diminta: [], rutin: null });
    return this.p.ai.kabari();
  }

  private catat(bagian: keyof Mcp["rutin"], id: string[]) {
    const { sambungan } = this.p.ai;
    if (!sambungan.rutin) return;
    for (const x of id) this.rutin[bagian].add(x);
    sambungan.rutin = { ...sambungan.rutin, [bagian]: this.rutin[bagian].size };
  }

  /** Judul dan nama perusahaan berasal dari luar, jadi tidak ikut ditulis sebagai perintah pengguna. */
  private perintah(isi: MintaClaude): string {
    if (isi.jenis === "nilai") return `Nilai ${isi.lowongan.length} lowongan yang kuminta di Rolecub dengan CV-ku, sampai habis. Simpan nilainya, lalu cukup ringkas hasilnya.`;
    if (isi.jenis === "pilih") return "Dari lowongan yang sudah dinilai di Rolecub, mana 3 yang paling layak kulamar, dan kenapa?";
    if (isi.jenis === "kriteria") return "Baca CV, kriteria pencarian, dan nilai lowonganku di Rolecub, lalu usulkan perubahan kriteria supaya lowongan yang masuk makin cocok. Titipkan usulannya di Rolecub, dan jelaskan singkat alasannya.";
    if (isi.jenis === "rutin")
      return `Jalankan rutinitas harianku di Rolecub: (1) Ambil lowongan terbaru. (2) Nilai paling banyak ${RUTIN.nilai} lowongan yang belum dinilai, terbaru dulu. (3) Beri bintang paling banyak ${RUTIN.bintang} lowongan dengan skor tertinggi yang belum dibintangi, asal skornya minimal ${RUTIN.skor}. (4) Siapkan draf untuk yang baru dibintangi. Jangan buka formulirnya. Terakhir, ringkas hasilnya dan sebutkan apa yang perlu kujawab sendiri.`;
    const ada = !!this.p.ai.draf(isi.id);
    if (isi.jenis === "lamar") return `Siapkan draf lamaran untuk lowongan yang kupilih di Rolecub (id ${isi.id}), simpan, lalu buka formulirnya.${ada ? " Draf yang lama boleh diganti." : ""}`;
    if (!ada) throw new Galat(409, "Belum ada surat lamarannya");
    return `Ubah surat lamaran untuk lowongan yang kupilih di Rolecub (id ${isi.id}) ${GAYA[isi.gaya]}. Langsung simpan suratnya.`;
  }

  private daftarkan() {
    try {
      this.p.pasangan();
      this.p.ai.sambungan.terdaftar = this.p.claude.daftarkan();
    } catch (error) {
      console.error(error);
      this.p.ai.sambungan.terdaftar = false;
    }
  }

  /** Menunjukkan berkas ekstensinya di folder, untuk diseret ke aplikasi Claude. */
  tampilkan() {
    if (!this.server) throw new Galat(409, "Nyalakan dulu sambungannya");
    this.p.tampilkan(this.p.pasangan());
  }

  private mulai() {
    const jalur: Jalur = { pipa: pipa(this.p.data), token: randomBytes(32).toString("hex") };
    const server = net.createServer((soket) => this.terima(soket, jalur.token));
    server.on("error", (error) => console.error("Sambungan Claude:", error));
    server.listen(jalur.pipa);
    this.server = server;
    fs.writeFileSync(path.join(this.p.data, BERKAS_JALUR), JSON.stringify(jalur), { mode: 0o600 });
  }

  tutup() {
    if (!this.server) return;
    this.server.close();
    this.server = undefined;
    for (const s of this.soket) s.destroy();
    fs.rmSync(path.join(this.p.data, BERKAS_JALUR), { force: true });
  }

  private terima(soket: net.Socket, token: string) {
    let masuk = "";
    this.soket.add(soket);
    soket.on("close", () => this.soket.delete(soket));
    soket.on("error", () => soket.destroy());
    soket.setEncoding("utf-8").setTimeout(60_000, () => soket.destroy());
    const baca = (potongan: string) => {
      masuk += potongan;
      if (masuk.length > MAKS) return void soket.destroy();
      const akhir = masuk.indexOf("\n");
      if (akhir < 0) return;
      soket.off("data", baca);
      void this.jawab(masuk.slice(0, akhir), token).then((jawaban) => soket.end(JSON.stringify(jawaban)));
    };
    soket.on("data", baca);
  }

  private async jawab(baris: string, token: string): Promise<Jawaban> {
    try {
      const minta = JSON.parse(baris) as Permintaan;
      if (minta.token !== token) return { galat: "Token tidak cocok" };
      return { hasil: minta.alat === null ? daftarAlat() : await this.panggil(minta.alat, minta.isi) };
    } catch (error) {
      if (error instanceof Galat) return { galat: error.message };
      console.error(error);
      return { galat: "Terjadi kesalahan di Rolecub" };
    }
  }

  private async panggil(nama: string, isi: unknown): Promise<string> {
    if (!Object.hasOwn(SKEMA, nama)) throw new Galat(404, "Alat ini tidak ada di versi Rolecub yang terpasang");
    const periksa = SKEMA[nama as NamaAlat].safeParse(isi);
    if (!periksa.success) throw new Galat(400, periksa.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
    const hasil = await (this.alat[nama as NamaAlat] as (isi: unknown) => string | Promise<string>)(periksa.data);
    // selagi membaca formulir, sambungannya bisa sudah dimatikan atau akunnya berganti
    if (!this.server) throw new Galat(409, "Sambungannya sudah dimatikan");
    setelan.tulis(this.p.db, "mcp_terakhir", new Date().toISOString());
    this.p.ai.kabari();
    return hasil;
  }

  private alat: { [N in NamaAlat]: (isi: Isi<N>) => string | Promise<string> } = {
    baca_cv: async () => {
      const cv = this.p.ai.cv();
      if (!cv) throw new Galat(404, "Belum ada CV. Minta pengguna mengunggahnya di panel CV Rolecub.");
      const teks = cv.teks ?? (await teksPdf(cv.berkas).catch(() => ""));
      const catatan = cv.teks
        ? ""
        : teks
          ? "\n\nTeks ini diambil mentah dari PDF. Rapikan dan simpan dulu dengan simpan_isi_cv."
          : "\n\nTeks PDF-nya tidak bisa diambil. Minta pengguna melampirkan PDF CV-nya di percakapan ini, lalu simpan isinya dengan simpan_isi_cv.";
      return `versi_cv: ${cv.versi}\n\n<cv>\n${teks || "(kosong)"}\n</cv>\n\n<info_tambahan>\n${cv.fakta || "(kosong)"}\n</info_tambahan>${catatan}`;
    },

    simpan_isi_cv: ({ versi_cv, teks, kontak }) => {
      this.p.ai.simpanBacaan(versi_cv, teks, kontak);
      return "Isi CV tersimpan.";
    },

    daftar_lowongan: ({ saringan, cari, jumlah }) => {
      const kata = cari.trim().toLowerCase();
      const diminta = new Set(this.p.ai.sisaDiminta());
      const uji: Record<typeof saringan, (l: Lowongan) => boolean> = {
        semua: () => true,
        diminta: (l) => diminta.has(l.id),
        disimpan: (l) => l.lamaran?.tahap === "disimpan",
        belum_dinilai: (l) => !l.kecocokan || l.kecocokan.usang,
        sudah_dinilai: (l) => !!l.kecocokan && !l.kecocokan.usang && (!l.lamaran || l.lamaran.tahap === "disimpan"),
      };
      const cocok = daftarAktif(this.p.db).filter((l) => uji[saringan](l) && (!kata || `${l.judul} ${l.perusahaan} ${l.lokasi}`.toLowerCase().includes(kata)));
      if (saringan === "sudah_dinilai") cocok.sort((a, b) => b.kecocokan!.skor - a.kecocokan!.skor);
      const baris = cocok.slice(0, jumlah).map((l) => JSON.stringify({ id: l.id, judul: l.judul, perusahaan: l.perusahaan, lokasi: l.lokasi, posting: l.posting, tahap: l.lamaran?.tahap, skor: l.kecocokan?.skor, skor_dari_cv_lama: l.kecocokan?.usang || undefined }));
      return `${cocok.length} lowongan, ditampilkan ${baris.length}.\n\n<lowongan>\n${baris.join("\n")}\n</lowongan>`;
    },

    baca_lowongan: async ({ id }) => {
      const semua = [...new Set(id)].map((x) => detail(this.p.db, x));
      const formulir = await Promise.all(semua.map((l) => bacaFormulir({ sistem: l.sistem, papan: l.perusahaan, link: l.link })));
      return semua
        .map((l, i) => {
          this.formulir.set(l.id, formulir[i]!);
          const { isi, kecocokan, lamaran } = l;
          const draf = this.p.ai.draf(l.id);
          const tanya = formulir[i]?.map(({ kolom: _, ...p }, n) => JSON.stringify({ nomor: n + 1, ...p })).join("\n") || "(tidak bisa dibaca)";
          const ada = draf ? `\n\n<draf>\n${draf.surat}\n${draf.jawaban.map((j, n) => JSON.stringify({ nomor: n + 1, isi: j.isi, tanya: j.tanya })).join("\n")}\n</draf>` : "";
          const ringkas = { id: l.id, judul: l.judul, perusahaan: l.perusahaan, lokasi: l.lokasi, bentuk: l.bentuk, posting: l.posting, tenggat: l.tenggat, link: l.link, tahap: lamaran?.tahap, nilai: kecocokan ?? undefined };
          return `<lowongan>\n${JSON.stringify(ringkas)}\n${isi}\n</lowongan>\n\n<formulir>\n${tanya}\n</formulir>${ada}`;
        })
        .join("\n\n");
    },

    simpan_nilai: ({ versi_cv, nilai }) => {
      this.p.ai.simpanNilai(versi_cv, nilai);
      this.catat("dinilai", nilai.map((n) => n.id));
      return `${nilai.length} nilai tersimpan.`;
    },

    simpan_draf: async ({ versi_cv, id, surat, jawaban, ganti }) => {
      const l = detail(this.p.db, id);
      if (!this.formulir.has(id)) throw new Galat(409, "Baca dulu lowongannya dengan baca_lowongan, supaya nomor pertanyaannya cocok");
      const isi = this.p.ai.simpanDraf(versi_cv, id, { surat, jawaban }, this.formulir.get(id)!, ganti);
      this.catat("draf", [id]);
      const sisa = isi.filter((j) => !j.isi && (j.wajib || j.tanya)).map((j) => `- ${j.label}: ${j.tanya}`);
      return `Draf untuk ${l.judul} tersimpan, belum dikirim.${sisa.length ? `\n\nPerlu dijawab pengguna sendiri:\n${sisa.join("\n")}` : ""}`;
    },

    simpan_surat: ({ id, surat }) => {
      this.p.ai.simpanSurat(id, surat);
      return "Surat lamaran tersimpan.";
    },

    atur_tahap: ({ perubahan }) => {
      const { db, ai, sumber } = this.p;
      // diperiksa semua dulu, jadi tidak ada yang berubah separuh
      const lama = perubahan.map(({ id, tahap }) => {
        const l = detail(db, id);
        if (tahap === "disimpan" && l.lamaran && l.lamaran.tahap !== "disimpan") throw new Galat(409, `Tidak ada yang diubah. Lowongan ${id} sudah di tahap ${l.lamaran.tahap}; pengguna bisa mengembalikannya sendiri di Rolecub.`);
        return l.lamaran;
      });
      perubahan.forEach(({ id, tahap }, i) => {
        simpanLamaran(db, id, { tahap, catatan: lama[i]?.catatan ?? "" });
        sumber.lamaranBerubah(id);
      });
      this.catat("dibintangi", perubahan.filter((x, i) => x.tahap === "disimpan" && !lama[i]).map((x) => x.id));
      ai.sambungan.berubah++;
      return `${perubahan.length} lowongan diubah.`;
    },

    ambil_lowongan: async () => {
      const { db, sumber } = this.p;
      if (!sumber.status().berjalan) sumber.mulai();
      const batas = Date.now() + TUNGGU;
      while (this.server && sumber.status().berjalan && Date.now() < batas) await new Promise((r) => setTimeout(r, 200));
      const { berjalan, gagal } = sumber.status();
      const belum = this.server ? daftarAktif(db).filter((l) => !l.kecocokan || l.kecocokan.usang).length : 0;
      return `${berjalan ? "Pengambilan masih berjalan di Rolecub; lanjutkan dengan yang sudah ada." : gagal ? `Belum bisa diperbarui: ${gagal} Lanjutkan dengan yang sudah ada.` : "Daftar lowongan sudah diperbarui."} ${belum} belum dinilai.`;
    },

    buka_formulir: async ({ id }) => {
      const l = detail(this.p.db, id);
      const { formulir } = this.p;
      // yang sedang diisi pengguna tidak boleh hilang
      const lain = formulir.status();
      if (lain && lain.keadaan !== "terkirim" && lain.keadaan !== "gagal") throw new Galat(409, `Formulir ${lain.judul} di ${lain.perusahaan} masih terbuka di Rolecub. Minta pengguna menyelesaikan atau menutupnya dulu.`);
      let jeda: NodeJS.Timeout | undefined;
      await Promise.race([formulir.buka(id), new Promise((r) => (jeda = setTimeout(r, TUNGGU)))]).finally(() => clearTimeout(jeda));
      const s = formulir.status();
      if (s?.id !== id) throw new Galat(409, "Formulirnya ditutup sebelum selesai dibuka");
      if (s.keadaan === "gagal") throw new Galat(503, `${s.pesan} Alamat lowongannya: ${l.link}`);
      const kosong = s.kosong.length ? `\nKolom wajib yang masih kosong:\n${s.kosong.map((k) => `- ${k}`).join("\n")}` : "";
      return `Formulir ${l.judul} terbuka di Rolecub${s.keadaan === "memuat" ? " dan masih dimuat" : `, ${s.terisi} kolom terisi`}. Lamarannya belum dikirim: minta pengguna memeriksa lalu menekan Kirim di sana.${s.pesan ? `\n${s.pesan}` : ""}${kosong}`;
    },

    baca_kriteria: () => {
      const { db } = this.p;
      const kriteria = bacaKriteria(db);
      if (!kriteria) throw new Galat(404, "Kriterianya belum diisi. Minta pengguna mengisinya di Rolecub.");
      const semua = daftarAktif(db);
      const dilewati = daftar(db).filter((l) => l.lamaran?.tahap === "dilewati");
      const dinilai = semua.filter((l) => l.kecocokan && !l.kecocokan.usang).sort((a, b) => b.kecocokan!.skor - a.kecocokan!.skor);
      const belum = semua.filter((l) => !l.kecocokan || l.kecocokan.usang);
      const baris = (isi: Lowongan[]) =>
        isi.map((l) => JSON.stringify({ judul: l.judul, perusahaan: l.perusahaan, lokasi: l.lokasi, pencarian: l.hasil.map((h) => h.pencarian), skor: l.kecocokan && !l.kecocokan.usang ? l.kecocokan.skor : undefined, alasan_skor: l.kecocokan && !l.kecocokan.usang ? l.kecocokan.ringkas : undefined, tahap: l.lamaran?.tahap })).join("\n") || "(tidak ada)";
      const tinggi = dinilai.slice(0, CONTOH);
      const bagian = (nama: string, isi: Lowongan[]) => `<lowongan kelompok="${nama}">\n${baris(isi)}\n</lowongan>`;
      return `versi_kriteria: ${versiKriteria(kriteria)}\n\n<kriteria>\n${JSON.stringify(kriteria)}\n</kriteria>\n\n${semua.length} lowongan tampil, ${dinilai.length} sudah dinilai.\n\n${bagian("skor tertinggi", tinggi)}\n\n${bagian("skor terendah", dinilai.slice(tinggi.length).slice(-CONTOH))}\n\n${bagian("belum dinilai", belum.slice(0, CONTOH))}\n\n${bagian("disisihkan pengguna", dilewati.slice(0, CONTOH))}`;
    },

    usulkan_kriteria: ({ versi_kriteria, alasan, ...kriteria }) => {
      const { hilang, layak } = titipUsulan(this.p.db, versi_kriteria, kriteria, alasan);
      return `Usulan dititipkan di Rolecub, belum berlaku. ${hilang} lowongan yang sekarang tampil tidak akan lolos lagi${layak ? `, termasuk ${layak} yang skornya minimal ${SKOR_LAYAK}. Pertimbangkan untuk memperbaiki usulannya` : ""}. Minta pengguna memeriksa dan menyetujuinya di panel Kriteria.`;
    },
  };
}

/** Nama baru tiap kali menyala, jadi tidak bisa diduduki lebih dulu oleh program lain. */
const pipa = (data: string) => {
  const nama = `rolecub-${randomBytes(12).toString("hex")}`;
  return process.platform === "win32" ? `\\\\.\\pipe\\${nama}` : path.join(data, `${nama}.sock`);
};
