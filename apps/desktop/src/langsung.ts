/** Keadaan pengambilan di server, dikirim lewat WebSocket begitu berubah, jadi tidak perlu ditanyakan berkala. */
import type { StatusRadar } from "@rolecub/core";

const JEDA_MAKS = 5 * 60_000;
export type Langsung = { tersambung: () => boolean; sambungUlang: () => void; tutup: () => void };

/** `tanya` dipanggil tiap tersambung: yang terlewat selagi putus diambil sekali. */
export function dengarServer(server: string, tanya: () => Promise<StatusRadar>, terima: (status: StatusRadar) => void, jedaAwal = 3000): Langsung {
  let socket: WebSocket | undefined;
  let ulang: NodeJS.Timeout | undefined;
  let gagal = 0;
  let ditutup = false;

  function buka() {
    clearTimeout(ulang);
    const ini = (socket = new WebSocket(`${server.replace(/^http/, "ws")}/api/v1/radar/ws`));
    const berlaku = () => !ditutup && socket === ini;
    let adaPesan = false;
    ini.onopen = () => {
      gagal = 0;
      // pesan yang datang lebih dulu sudah lebih baru daripada jawaban ini
      tanya().then((status) => berlaku() && !adaPesan && terima(status), () => {});
    };
    ini.onmessage = (pesan) => {
      if (!berlaku()) return;
      try {
        const { data } = JSON.parse(String(pesan.data)) as { data?: StatusRadar };
        if (typeof data?.berjalan !== "boolean") return;
        adaPesan = true;
        terima(data);
      } catch {
        // bukan pesan kita
      }
    };
    ini.onclose = () => {
      if (!berlaku()) return;
      socket = undefined;
      // jedanya diacak, supaya semua aplikasi tidak menyambung bersamaan sesudah server menyala lagi
      ulang = setTimeout(buka, Math.min(jedaAwal * 2 ** gagal++, JEDA_MAKS) * (0.5 + Math.random()));
    };
  }
  const putus = () => {
    clearTimeout(ulang);
    const lama = socket;
    socket = undefined;
    lama?.close();
  };
  buka();
  return {
    tersambung: () => socket?.readyState === WebSocket.OPEN,
    // laptop yang baru bangun bisa punya socket mati tanpa diberi tahu
    sambungUlang: () => ditutup || (putus(), buka()),
    tutup: () => ((ditutup = true), putus()),
  };
}
