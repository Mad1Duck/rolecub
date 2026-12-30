import type { Pengguna } from "@rolecub/core";
import { api, Button, RequestError } from "@rolecub/ui";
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
        <img src="/logo.svg" alt="" className="mx-auto mb-3 size-16" />
        <h1 className="text-2xl font-bold">Rolecub</h1>
        <p className="mt-1 text-[15px] font-medium">Temukan peranmu. Lamar dengan berani.</p>
        <p className="mt-2 text-[15px] leading-normal text-muted">Lowongan remote yang cocok dengan kriteriamu, diperbarui setiap hari.</p>
      </div>
      {gagal && <p role="alert" className="text-danger">Belum berhasil masuk. Coba lagi.</p>}
      <Button asChild variant="outline" className="h-11 px-5 lg:h-11">
        <a href="/api/v1/akun/masuk"><img src="/google.svg" alt="" className="size-5" /> Masuk dengan Google</a>
      </Button>
    </main>
  );
}
