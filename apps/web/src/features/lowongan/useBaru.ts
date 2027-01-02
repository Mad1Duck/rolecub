import type { Lowongan } from "@rolecub/core";
import { useCallback, useEffect, useState } from "react";

const HARI = 86_400_000;
/** Yang sudah selama ini tidak tampil dilupakan. */
const INGAT = 60 * HARI;

type Terlihat = Record<string, number>;

function baca(kunci: string): Terlihat | null {
  try {
    return JSON.parse(localStorage.getItem(kunci) ?? "null");
  } catch {
    return null;
  }
}

/** Lowongan baru = pertama kali tampil di layar ini dalam 24 jam terakhir. Waktunya dihitung sejak halamannya benar-benar dilihat, bukan sejak diambil. */
export function useBaru(baris: Lowongan[] | undefined, pemilik = "") {
  const kunci = `rolecub-terlihat-${pemilik}`;
  const [terlihat, setTerlihat] = useState(() => baca(kunci));
  const [kini, setKini] = useState(Date.now);

  useEffect(() => {
    if (!baris) return;
    const catat = () => {
      if (document.visibilityState === "hidden") return;
      const saat = Date.now();
      const lama = baca(kunci);
      // pertama kali dipakai: yang sudah ada tidak dianggap baru
      const sejak = lama ? saat : saat - HARI;
      const tampil = new Set(baris.map((b) => b.id));
      const baru: Terlihat = Object.fromEntries(Object.entries(lama ?? {}).filter(([id, waktu]) => tampil.has(id) || saat - waktu < INGAT));
      for (const id of tampil) baru[id] ??= sejak;
      try {
        localStorage.setItem(kunci, JSON.stringify(baru));
      } catch {
        // penyimpanan penuh atau dimatikan: tandanya hanya berlaku sampai halaman ditutup
      }
      setTerlihat(baru);
      setKini(saat);
    };
    catat();
    document.addEventListener("visibilitychange", catat);
    return () => document.removeEventListener("visibilitychange", catat);
  }, [baris, kunci]);

  return useCallback((b: Lowongan) => !!terlihat && (terlihat[b.id] ?? kini) > kini - HARI, [terlihat, kini]);
}
