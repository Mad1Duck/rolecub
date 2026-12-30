/** Jembatan dari aplikasi desktop (apps/desktop/src/preload.ts). Kosong kalau dibuka di browser biasa. */
type Jembatan = { dengar: (saluran: string, terima: (data: unknown) => void) => () => void };

export const desktop = (window as { rolecub?: Jembatan }).rolecub;
