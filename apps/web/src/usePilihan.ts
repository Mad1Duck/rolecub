import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const dengar = (kabari: () => void) => {
  window.addEventListener("popstate", kabari);
  return () => window.removeEventListener("popstate", kabari);
};

const LEBAR = matchMedia("(min-width: 64rem)");
/** Cukup lebar untuk daftar dan detail bersebelahan. */
export const useLebar = () =>
  useSyncExternalStore(
    (kabari) => {
      LEBAR.addEventListener("change", kabari);
      return () => LEBAR.removeEventListener("change", kabari);
    },
    () => LEBAR.matches,
  );

/** Lowongan yang dibuka, disimpan di alamat (#id) supaya bisa ditautkan. Di layar kecil, tombol kembali menutup panelnya. */
export function usePilihan(lebar: boolean) {
  const [id, setId] = useState(() => location.hash.slice(1));
  useEffect(() => dengar(() => setId(location.hash.slice(1))), []);

  const buka = useCallback(
    (baru: string) => {
      if (lebar) history.replaceState(null, "", `#${baru}`);
      else history.pushState({ panel: true }, "", `#${baru}`);
      setId(baru);
    },
    [lebar],
  );
  const tutup = useCallback(() => {
    if (history.state?.panel) return history.back();
    history.replaceState(null, "", location.pathname);
    setId("");
  }, []);
  return { id, buka, tutup };
}
