# Menyambungkan Rolecub ke Gmail

Google hanya memberi akses Gmail ke aplikasi yang terdaftar. Panduan ini untuk yang membangun Rolecub, dan cukup dilakukan sekali. Pengguna aplikasinya tinggal menekan **Sambungkan Gmail**.

## 1. Buat project dan aktifkan Gmail API

1. Buka [Google Cloud Console](https://console.cloud.google.com/projectcreate) dan buat project bernama `Rolecub`.
2. Pastikan project itu yang terpilih di bagian atas halaman, lalu buka [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) dan klik **Enable**.

Kalau Google langsung menawarkan **Create credentials**, pilih **Gmail API** dan **User data**. Isi App name dengan `Rolecub`, dan biarkan logonya kosong. Bagian Scopes boleh dilewati, karena Rolecub meminta izinnya sendiri saat disambungkan. Kalau mau diisi, cukup `https://www.googleapis.com/auth/gmail.readonly`.

## 2. Atur siapa yang boleh menyambung

Buka [Audience](https://console.cloud.google.com/auth/audience):

- User type: **External**
- Publishing status: **In production**, lewat tombol **Publish app**

Tombolnya baru aktif sesudah [Branding](https://console.cloud.google.com/auth/branding) berisi alamat situs dan kebijakan privasi (`/privasi.html` di situs Rolecub). Biarkan logonya kosong, karena logo mewajibkan verifikasi.

Kalau statusnya dibiarkan **Testing**, hanya alamat di Test users yang bisa menyambung dan izinnya habis tiap 7 hari.

## 3. Buat client dan unduh JSON-nya

1. Buka [Clients](https://console.cloud.google.com/auth/clients), lalu klik **Create client**.
2. Application type: **Desktop app**. Jenis lain ditolak saat aplikasi dibangun.
3. Name: `Rolecub Desktop`, lalu klik **Create**.
4. Unduh JSON-nya.

Login akun Rolecub memakai client lain yang berjenis Web. Caranya di [panduan login](../api/README.md).

## 4. Taruh berkasnya, lalu bangun

Pindahkan `client_secret_….json` ke folder ini (`apps/desktop/`). Namanya tidak perlu diganti, dan hanya boleh ada satu. Lalu dari folder ini:

```sh
bun run dist
```

Pemasangnya ada di `release/`. Kalau aplikasinya memakai akun, salin dulu `.env.example` ke `.env` di folder ini dan isi `ROLECUB_SERVER`.

Berkas JSON-nya diabaikan git. Jangan mengirimnya lewat chat atau memasukkannya ke repo.

## 5. Sambungkan

1. Buka Rolecub, klik **Email**, lalu **Sambungkan Gmail**.
2. Pilih akun Gmail-nya.
3. Google memperingatkan bahwa aplikasinya belum diverifikasi. Klik **Continue**.
4. Izinkan Rolecub membaca email. Kalau ada kotak centang, centang.

## Kalau ada masalah

| Yang terlihat | Penyebab dan jalan keluarnya |
| --- | --- |
| "Access blocked" di browser | Statusnya masih Testing dan alamatnya belum ada di Test users (langkah 2). |
| "Versi ini belum terdaftar di Google" | Aplikasinya dibangun tanpa berkas JSON. Ulangi langkah 4. |
| "Gmail API belum diaktifkan" | Aktifkan di project yang sama (langkah 1), tunggu beberapa menit, lalu coba lagi. |
| "Izin membaca Gmail belum dicentang" | Sambungkan lagi dan centang izinnya. |
| "Izin Gmail habis" | Selama statusnya Testing, izin berlaku 7 hari. Klik **Sambungkan lagi**. |
| "bukan dari OAuth client jenis Desktop app" saat membangun | Buat client baru berjenis Desktop app (langkah 3). |

## Batas 100 akun

Selama belum diverifikasi, paling banyak 100 akun bisa menyambungkan Gmail selama umur project, dan semuanya melihat peringatan Google. Untuk menghilangkannya perlu [verifikasi Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) dan mungkin audit keamanan.
