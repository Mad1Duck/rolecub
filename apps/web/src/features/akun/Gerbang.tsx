import type { Pengguna } from "@rolecub/core";
import { api, RequestError } from "@rolecub/ui";
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useState } from "react";
import { Gagal } from "@/components";

// tidak ikut dimuat oleh yang sudah masuk
const Landing = lazy(() => import("../landing/Landing"));

/** Di browser, isinya baru tampil sesudah masuk. Sebelumnya halaman perkenalan. */
export function Gerbang({ children }: { children: (akun: Pengguna) => ReactNode }) {
  const [akun, setAkun] = useState<Pengguna | null>();
  const [galat, setGalat] = useState("");
  const periksa = useCallback(() => {
    setGalat("");
    api<Pengguna>("/akun/saya", undefined, "GET").then(setAkun, (error) => (error instanceof RequestError && error.status === 401 ? setAkun(null) : setGalat("Server tidak bisa dihubungi")));
  }, []);
  useEffect(periksa, [periksa]);

  if (akun) return children(akun);
  if (galat) return <Gagal pesan={galat} onRetry={periksa} />;
  if (akun === undefined) return null;
  return (
    <Suspense>
      <Landing gagal={new URLSearchParams(location.search).get("masuk") === "gagal"} />
    </Suspense>
  );
}
