# Login Google untuk akun Rolecub

Panduan ini untuk yang menjalankan server Rolecub. Tanpa langkah ini, server di laptop memakai login uji, dan server production tidak mau menyala.

Login memakai OAuth client berjenis **Web**. Client **Desktop** dari [panduan Gmail](../desktop/README.md) tidak bisa dipakai di sini, tetapi keduanya boleh berada di project Google yang sama.

## 1. Siapkan project

Pakai project `Rolecub` yang sudah dibuat untuk Gmail. Kalau belum ada, [buat project](https://console.cloud.google.com/projectcreate), lalu isi nama aplikasi dan email di [Branding](https://console.cloud.google.com/auth/branding).

Tidak ada API yang perlu diaktifkan dan tidak ada scope yang perlu ditambahkan. Rolecub hanya meminta nama dan email (`openid profile email`). Email hanya disimpan untuk pengelola.

## 2. Buat client Web

1. Buka [Clients](https://console.cloud.google.com/auth/clients), lalu klik **Create client**.
2. Application type: **Web application**.
3. Name: `Rolecub Web`.
4. **Authorized JavaScript origins**: biarkan kosong.
5. **Authorized redirect URIs**: tambahkan alamat yang dipakai.

   | Dipakai untuk | Redirect URI |
   | --- | --- |
   | Docker di laptop | `http://localhost:8088/api/v1/akun/google/callback` |
   | `bun run dev` | `http://localhost:5178/api/v1/akun/google/callback` |
   | Production | `https://<domain aplikasi>/api/v1/akun/google/callback` |

   Alamatnya harus sama persis, termasuk `http` atau `https`, port, dan tanpa garis miring di akhir. Selain localhost harus `https`.
6. Klik **Create**, lalu salin **Client ID** dan **Client secret**. Secret hanya ditampilkan sekali. Kalau hilang, buat secret baru di client yang sama.

Untuk production sebaiknya buat client Web kedua, supaya secret di laptop dan di server berbeda.

## 3. Isi `.env`

```sh
GOOGLE_CLIENT_ID=….apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=…
```

| Cara menjalankan | Berkas | Sesudah diisi |
| --- | --- | --- |
| Docker di laptop | `.env` di folder utama | `docker compose up -d api` |
| `bun run dev` | `apps/api/.env` | jalankan ulang `bun run dev` |
| Production | `~/apps/rolecub/.env` di mesin runner | jalankan workflow **Deploy to VPS** |

Jangan mengirim secret lewat chat atau memasukkannya ke git.

## 4. Coba

1. Buka http://localhost:8088 dan klik **Masuk dengan Google**. Yang muncul harus halaman pilih akun Google, bukan Login uji.
2. Di aplikasi desktop, klik **Masuk**, lalu **Masuk dengan Google**. Client-nya sama, jadi aplikasi desktop tidak perlu dibangun ulang.

Akun dari login uji tidak tersambung ke akun Google. Kriteria dan catatan di akun uji tidak ikut pindah.

## Siapa yang bisa masuk

Semua pemilik akun Google, walaupun project-nya masih berstatus **Testing**. Batas Test users dan masa berlaku 7 hari [tidak berlaku](https://support.google.com/cloud/answer/15549945) untuk aplikasi yang hanya meminta nama dan email. Keduanya tetap berlaku untuk sambungan Gmail, jadi jangan menghapus daftar Test users.

## Pengelola sumber lowongan

Isi `ADMIN_EMAIL` di `.env` dengan email Google yang boleh menambah perusahaan, dipisah koma, lalu terapkan seperti langkah 3. Pemiliknya perlu keluar lalu masuk lagi, dan menu **Akun** akan memuat **Sumber lowongan**. Email yang dihapus dari daftar langsung kehilangan izinnya.

## Kalau ada masalah

| Yang terlihat | Penyebab dan jalan keluarnya |
| --- | --- |
| Masih muncul Login uji | `.env` belum terbaca, atau salah satu dari dua isinya masih kosong. Ulangi langkah 3. |
| `redirect_uri_mismatch` | Alamatnya belum terdaftar atau tidak sama persis (langkah 2). Perubahan di Google butuh 5 menit sampai beberapa jam. |
| `redirect_uri_mismatch` di production, dan alamat di pesannya `http://` | Reverse proxy belum meneruskan header `X-Forwarded-Proto: https`. |
| `invalid_client` di halaman Google | `GOOGLE_CLIENT_ID` salah salin. |
| "Belum berhasil masuk" sesudah memilih akun | `GOOGLE_CLIENT_SECRET` salah, atau berasal dari client lain. |
| `isi GOOGLE_CLIENT_ID di .env` saat deploy | `.env` di mesin runner belum diisi (langkah 3). |
