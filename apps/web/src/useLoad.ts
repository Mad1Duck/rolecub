import { api, RequestError } from "@rolecub/ui";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { desktop } from "./desktop";

function pesan(error: unknown) {
  // sesinya berakhir: halaman masuk ditampilkan
  if (!desktop && error instanceof RequestError && error.status === 401) location.reload();
  return error instanceof Error ? error.message : "Ada yang salah";
}

/** Jalankan aksi; kesalahan ditampilkan sebagai toast. */
export async function attempt(work: () => Promise<unknown>, done?: string) {
  try {
    await work();
    if (done) toast.success(done);
    return true;
  } catch (error) {
    toast.error(pesan(error));
    return false;
  }
}

/** Seperti `attempt`, untuk di dalam dialog: toast tertutup dialognya, jadi kesalahannya dikembalikan sebagai teks. */
export function useKerja() {
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState("");
  const jalankan = useCallback(async (work: () => Promise<unknown>, done?: string) => {
    setSibuk(true);
    setGalat("");
    try {
      await work();
      if (done) toast.success(done);
      return true;
    } catch (error) {
      setGalat(pesan(error));
      return false;
    } finally {
      setSibuk(false);
    }
  }, []);
  return { sibuk, galat, jalankan };
}

/** Ambil data tiap `path` atau `versi` berubah; saat hanya versinya, data lama tetap tampil sampai yang baru datang. Jawaban yang terlambat dari path lama diabaikan. */
export function useLoad<T>(path: string, versi = 0) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const [ulang, setUlang] = useState(0);
  useEffect(() => {
    let aktif = true;
    api<T>(path, undefined, "GET")
      .then((data) => aktif && setState({ path, data }))
      .catch((error) => aktif && setState({ path, error: pesan(error) }));
    return () => void (aktif = false);
  }, [path, ulang, versi]);
  const reload = useCallback(() => setUlang((n) => n + 1), []);
  return { ...(state.path === path ? state : { data: undefined, error: undefined }), reload };
}
