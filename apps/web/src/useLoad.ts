import { api } from "@loker/ui";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const pesan = (error: unknown) => (error instanceof Error ? error.message : "Ada yang salah");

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
