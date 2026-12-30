/** Port sementara di laptop ini, tempat browser mengantar hasil login. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const halaman = (judul: string, isi: string) => `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${judul}</title>
<body style="font:16px system-ui;color:#2a3547;max-width:24rem;margin:20vh auto;padding:0 1rem"><h1 style="font-size:1.25rem">${judul}</h1><p>${isi}</p>`;

export type Pintu = { port: number; tutup: () => void };
type Alat = {
  /** Alamat lain dijawab 404 tanpa mengganggu yang ditunggu. */
  milik: (query: URLSearchParams) => boolean;
  terima: (query: URLSearchParams) => Promise<void>;
  gagal: (pesan: string) => void;
  berhasil: string;
  batas: number;
};

export async function bukaPintu({ milik, terima, gagal, berhasil, batas }: Alat): Promise<Pintu> {
  const server = createServer((req, res) => {
    const tujuan = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method !== "GET" || tujuan.pathname !== "/" || !milik(tujuan.searchParams)) return void res.writeHead(404).end();
    const jawab = (judul: string, isi: string) => res.writeHead(200, { "content-type": "text/html; charset=utf-8", connection: "close" }).end(halaman(judul, isi));
    void terima(tujuan.searchParams).then(
      () => jawab(berhasil, "Halaman ini boleh ditutup. Lanjutkan di Rolecub."),
      (error: Error) => (jawab("Belum berhasil", "Kembali ke Rolecub, lalu coba lagi."), gagal(error.message)),
    );
  });
  await new Promise<void>((selesai, gagal) => server.once("error", gagal).listen(0, "127.0.0.1", selesai));
  const waktu = setTimeout(() => gagal("Waktunya habis. Coba lagi."), batas);
  return { port: (server.address() as AddressInfo).port, tutup: () => (clearTimeout(waktu), void server.close()) };
}
