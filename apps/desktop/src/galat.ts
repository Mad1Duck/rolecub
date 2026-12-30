/** Kesalahan yang pesannya boleh ditampilkan ke pengguna. */
export class Galat extends Error {
  constructor(readonly status: 400 | 401 | 404 | 409 | 503, pesan: string) {
    super(pesan);
  }
}
