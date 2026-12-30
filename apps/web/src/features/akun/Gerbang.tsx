import type { Pengguna } from "@loker/core";
import { api, Button, RequestError } from "@loker/ui";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Gagal } from "@/components";

/** Di browser, isinya baru tampil sesudah masuk. */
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
  const gagal = new URLSearchParams(location.search).get("masuk") === "gagal";
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-5 px-6 py-10 text-center">
      <div>
        <h1 className="text-2xl font-bold">Loker Radar</h1>
        <p className="mt-2 text-[15px] leading-normal text-muted">Lowongan remote yang cocok dengan kriteriamu, diperbarui setiap hari.</p>
      </div>
      {gagal && <p role="alert" className="text-danger">Belum berhasil masuk. Coba lagi.</p>}
      <Button asChild className="h-11 px-5 lg:h-11">
        <a href="/api/v1/akun/masuk">Masuk dengan Google</a>
      </Button>
    </main>
  );
}
