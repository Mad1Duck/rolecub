/** Usulan perubahan kriteria dari aplikasi Claude. Hanya dititipkan di sini; yang memberlakukannya pengguna, lewat tombol di Rolecub. */
import { createHash, randomUUID } from "node:crypto";
import { bedaKriteria, hariIni, type Kriteria, saringSemua, type UsulanKriteria } from "@rolecub/core";
import { kriteriaSchema } from "@rolecub/core/kriteria";
import { type Db, setelan } from "./db";
import { Galat } from "./galat";
import { daftarAktif } from "./lowongan";
import { bacaKriteria } from "./radar/kriteria";

const KUNCI = "usulan_kriteria";
/** Skor yang dianggap layak dilamar, sama dengan batas bintang di rutinitas harian. */
export const SKOR_LAYAK = 60;

/** Urutan kolom dari server bisa berbeda, jadi dirapikan dulu. */
export const versiKriteria = (k: Kriteria) => createHash("sha256").update(JSON.stringify(kriteriaSchema.parse(k))).digest("hex").slice(0, 16);

/** null = tidak ada, atau kriterianya sudah berubah sejak diusulkan. */
export function bacaUsulan(db: Db): UsulanKriteria | null {
  const isi = setelan.baca(db, KUNCI);
  const sekarang = isi && bacaKriteria(db);
  if (!isi || !sekarang) return null;
  const { versi, ...usulan } = JSON.parse(isi) as UsulanKriteria & { versi: string };
  return versi === versiKriteria(sekarang) ? usulan : null;
}

export const hapusUsulan = (db: Db) => setelan.tulis(db, KUNCI, null);

/** Yang ditampilkan halaman harus sama dengan yang disetujui. */
export function pastikanUsulan(db: Db, id: string) {
  const usulan = bacaUsulan(db);
  if (usulan?.id !== id) throw new Galat(409, "Usulan ini sudah tidak berlaku. Tutup dan buka lagi panelnya.");
  return usulan;
}

const pisah = (isi: string[]) => {
  const ada = new Set<string>();
  return isi.flatMap((x) => x.split(/[,\n]/)).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x && !ada.has(x.toLowerCase()) && ada.add(x.toLowerCase()));
};

export function titipUsulan(db: Db, versi: string, mentah: Kriteria, alasan: string[]): UsulanKriteria {
  const sekarang = bacaKriteria(db);
  if (!sekarang || versiKriteria(sekarang) !== versi) throw new Galat(409, "Kriterianya sudah berubah. Panggil baca_kriteria lagi.");
  const rapi = kriteriaSchema.safeParse({
    pencarian: mentah.pencarian.map((p) => ({ ...p, judul: pisah(p.judul), judul_dikecualikan: pisah(p.judul_dikecualikan), menerima: pisah(p.menerima) })),
    // nama perusahaan boleh memuat koma
    abaikan_perusahaan: mentah.abaikan_perusahaan,
  });
  if (!rapi.success) throw new Galat(400, rapi.error.issues[0]!.message);
  const kriteria = rapi.data;
  if (!bedaKriteria(sekarang, kriteria).length) throw new Galat(409, "Usulannya sama dengan kriteria sekarang. Tidak ada yang disimpan.");

  const hari = hariIni();
  // yang dilacak tetap tampil apa pun kriterianya
  const hilang = daftarAktif(db).filter((l) => {
    if (l.lamaran) return false;
    const calon = { perusahaan: l.perusahaan, judul: l.judul, lokasi: l.lokasi, remote: true, bentuk: l.bentuk, posting: l.posting };
    return saringSemua(calon, sekarang, hari).length > 0 && !saringSemua(calon, kriteria, hari).length;
  });
  const usulan: UsulanKriteria = { id: randomUUID(), kriteria, alasan, hilang: hilang.length, layak: hilang.filter((l) => l.kecocokan && !l.kecocokan.usang && l.kecocokan.skor >= SKOR_LAYAK).length };
  setelan.tulis(db, KUNCI, JSON.stringify({ ...usulan, versi }));
  return usulan;
}
