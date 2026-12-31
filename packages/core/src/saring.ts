/** Saringan lowongan: aturan yang sama di server dan di aplikasi desktop. */
import type { Kriteria, Pencarian } from "./kriteria";
import type { Lowongan, Status } from "./lowongan";
import { BURSA } from "./papan";

/** Huruf kecil tanpa tanda baca, diapit spasi, supaya "asia" tidak cocok dengan "Malaysia". */
export const kata = (teks?: string | null) => ` ${(teks ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase()} `;
export const ada = (daftar: readonly string[], teks?: string | null) => {
  const t = kata(teks);
  return daftar.some((d) => t.includes(kata(d)));
};

const NETRAL = new Set("remote fully 100 home based work from location locations flexible first or hybrid".split(" "));

/** cocok = wilayahnya disebut; cek = hanya "Remote"; null = wilayah lain. */
export function statusLokasi(lokasi: string, menerima: readonly string[]): Status | null {
  if (ada(menerima, lokasi)) return "cocok";
  return kata(lokasi).split(" ").some((k) => k && !NETRAL.has(k)) ? null : "cek";
}

export type Calon = { perusahaan: string; judul: string; lokasi: string; remote: boolean; bentuk: string | null; posting: string };

/** Status kalau lolos semua saringan, null kalau gugur. */
export function saring(b: Omit<Calon, "perusahaan">, p: Pencarian, hari: string): Status | null {
  if (!ada(p.judul, b.judul) || ada(p.judul_dikecualikan, b.judul)) return null;
  if (!b.posting || (Date.parse(hari) - Date.parse(b.posting)) / 86_400_000 > p.umur_maksimal_hari) return null;
  if (!b.remote || (b.bentuk && !(p.bentuk as string[]).includes(b.bentuk))) return null;
  return statusLokasi(b.lokasi, p.menerima);
}

/** Pencarian mana saja yang meloloskan lowongan ini. */
export function saringSemua(b: Calon, { pencarian, abaikan_perusahaan }: Kriteria, hari: string) {
  if (abaikan_perusahaan.some((x) => x.toLowerCase() === b.perusahaan.toLowerCase())) return [];
  return pencarian.flatMap((p) => {
    const status = saring(b, p, hari);
    return status ? [{ pencarian: p.nama, status }] : [];
  });
}

const URUTAN = Object.keys(BURSA);
const rapat = (teks: string) => kata(teks).replaceAll(" ", "");
const kunciKembar = (b: Pick<Lowongan, "perusahaan" | "judul">) => `${rapat(kata(b.perusahaan).replace(/ (inc|llc|ltd|gmbh|corp|limited) $/, ""))}/${rapat(b.judul)}`;

/** Lowongan yang sama sering dimuat ulang situs lowongan. Yang dari halaman karier perusahaannya didahulukan; yang dilacak pengguna tidak pernah dibuang. */
export function tanpaKembar<T extends Pick<Lowongan, "sistem" | "perusahaan" | "judul" | "lamaran">>(baris: T[]): T[] {
  // indexOf: halaman karier -1, jadi selalu paling dulu
  const terbaik = new Map<string, number>();
  for (const b of baris) terbaik.set(kunciKembar(b), Math.min(URUTAN.indexOf(b.sistem), terbaik.get(kunciKembar(b)) ?? 99));
  return baris.filter((b) => b.lamaran || URUTAN.indexOf(b.sistem) === terbaik.get(kunciKembar(b)));
}
