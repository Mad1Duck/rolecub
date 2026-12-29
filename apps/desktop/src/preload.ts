import { contextBridge, ipcRenderer } from "electron";

/** Satu-satunya jembatan ke halaman: mendengarkan siaran. Selebihnya lewat app://loker/api. */
contextBridge.exposeInMainWorld("loker", {
  dengar(saluran: string, terima: (data: unknown) => void) {
    const pendengar = (_event: unknown, dari: string, data: unknown) => dari === saluran && terima(data);
    ipcRenderer.on("siaran", pendengar);
    return () => void ipcRenderer.off("siaran", pendengar);
  },
});
