import { api } from "@rolecub/ui";
import { useCallback, useEffect, useState } from "react";
import { desktop } from "./desktop";

/** Keadaan `path` dari server, lalu diperbarui lewat WebSocket `path/ws` yang menyambung ulang sendiri, atau lewat jembatan di aplikasi desktop. null = tidak ada di sini. */
export function useLive<T>(path: string | null) {
  const [data, setData] = useState<T>();
  const [tersambung, setTersambung] = useState(true);
  // juga sesudah tersambung ulang: yang terlewat selagi putus diambil lagi
  const muat = useCallback(() => path && void api<T>(path, undefined, "GET").then(setData).catch(() => setTersambung(false)), [path]);

  useEffect(() => {
    if (!path) return;
    if (desktop) {
      const berhenti = desktop.dengar(path, (isi) => setData(isi as T));
      muat();
      return berhenti;
    }
    let socket: WebSocket;
    let ulang: number;
    const buka = () => {
      socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/v1${path}/ws`);
      socket.onopen = () => (setTersambung(true), muat());
      socket.onmessage = (pesan) => setData(JSON.parse(pesan.data).data);
      socket.onclose = () => {
        setTersambung(false);
        ulang = window.setTimeout(buka, 1500);
      };
    };
    buka();
    // laptop yang baru bangun bisa punya socket mati tanpa diberi tahu
    const bangun = () => document.visibilityState === "visible" && muat();
    document.addEventListener("visibilitychange", bangun);
    return () => {
      document.removeEventListener("visibilitychange", bangun);
      clearTimeout(ulang);
      socket.onclose = null;
      socket.close();
    };
  }, [path, muat]);

  return { data, setData, tersambung };
}
