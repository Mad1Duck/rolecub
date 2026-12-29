# Loker Radar

Monorepo Bun: `apps/api` (Hono + hono-forge + Drizzle + Postgres + BullMQ), `apps/web` (React + Vite), `apps/radar` (Python, pengambil dan penyaring lowongan), `packages/core` (tipe dan aturan bersama), `packages/ui` (gaya dan komponen bersama).

Pekerja menjalankan `apps/radar` sekali sehari dan menyimpan hasilnya ke Postgres; API menampilkannya dan mencatat lamaran.

Ada dua versi dengan tampilan yang sama: **desktop** (`apps/desktop`, Electron, berdiri sendiri) dan **Docker** (`apps/api` dan `apps/radar`). Datanya terpisah.

## Versi desktop

```sh
bun install
cd apps/desktop
bun run start    # bangun lalu buka
bun run test
bun run dist     # pemasang Windows di release/
```

- Data di `%APPDATA%\Loker Radar`: `loker.db` (SQLite), `loker.toml` (kriteria), `indeks/` (daftar perusahaan). `LOKER_DATA` memakai folder lain, untuk mencoba tanpa menyentuh data asli.
- Pengambilan lowongan ditulis ulang dalam TypeScript (`src/radar`) dan berjalan di proses terpisah, tiap pukul 06.00 WIB selama aplikasi menyala atau ada di baki. Yang terlewat dikejar saat dibuka.
- API key Claude dikunci dengan `safeStorage` (akun Windows). Halaman hanya menerima empat karakter terakhirnya.
- PDF CV dikirim ke Claude sekali untuk dijadikan teks (`bacaCv`). Penilaian dan draf memakai teks itu.
- **Lamar** membuka formulir asli perusahaan di dalam jendela (`src/formulir-jendela.ts`), mengisi kolom yang kosong (`src/isian.ts`), dan memasang CV. Tombol kirim tidak pernah ditekan oleh aplikasi. Sebagian situs mengunggah CV dan menyimpan isian begitu formulirnya terisi, sebelum tombol kirim ditekan.

## Menjalankan versi Docker

```sh
bun install
bun run infra:up     # Postgres :5436, Redis :6386
bun run db:migrate
bun run seed         # opsional: data contoh
bun run dev          # API :3110, web http://localhost:5178
```

Semua lewat Docker: `bun run docker:dev`, lalu buka http://localhost:8088.

`bun run test` butuh Redis dan Postgres yang sudah termigrasi. `bun run typecheck` memeriksa tipe.

## Pengambilan lowongan

Dikerjakan proses terpisah, **pekerja** (`apps/api/src/pekerja.ts`), lewat antrean BullMQ di Redis. Jadwalnya tiap hari pukul 06.00 WIB (`RADAR_JADWAL`); yang terlewat selagi laptop mati dikejar saat menyala lagi. Yang gagal dicoba lagi sejam kemudian, paling banyak 3 kali. Web punya tombol **Ambil** dan menerima kemajuannya lewat WebSocket `/v1/radar/ws`.

- Hasil masuk ke database tiap 60 perusahaan. Hasil lama baru dibersihkan setelah pengambilan sukses sampai akhir; tahap dan catatan lamaran tidak pernah diubah.
- Sampelnya `jumlah_papan` perusahaan, dipilih acak tetapi tetap menurut `benih`, dari semua situs.
- Pengambilan yang terputus dilanjutkan. Yang terulang paling banyak satu halaman indeks atau 60 perusahaan.
- Kriteria ada di `apps/radar/loker.toml`, dibaca pada pengambilan berikutnya tanpa build ulang.

## AI (Claude) di versi Docker

Isi `ANTHROPIC_API_KEY` di `.env`, lalu `bun run docker:dev`. Tanpa Docker, isi di `apps/api/.env`. Kosong = fitur ini mati.

- **Kecocokan CV**: skor 0-100, alasannya, dan yang kurang. Tidak berjalan sendiri, hanya saat tombol **Nilai** ditekan. Yang sudah dinilai dengan CV yang sama dilewati.
- **Siapkan lamaran**: surat lamaran dan jawaban formulir, yang bisa disunting. Pertanyaannya dibaca dari API publik Greenhouse; untuk Lever dan Ashby hanya suratnya. Yang tidak ada di CV dikosongkan dan ditandai. Aplikasi ini tidak pernah mengirim lamaran.
- Kodenya di `apps/api/src/modules/ai`. Panggilannya lewat antrean BullMQ `ai-*` di proses API, dua sekaligus, dan yang gagal tidak diulang sendiri karena berbayar.
- Modelnya `AI_MODEL` (bawaan `claude-opus-5-6`). Permintaan yang ditolak pengaman model dicoba dengan model cadangan Claude.

## Memperbarui container

```sh
bun run docker:dev       # API dan web; pekerja tidak disentuh
bun run docker:pekerja   # pekerja; ditolak selagi pengambilan berjalan (--paksa untuk tetap jalan)
```

Perbarui pekerja kalau `apps/radar`, `apps/api/src/infra`, atau skema database berubah. Tanpa Docker, jalankan `bun run dev:pekerja` (butuh Python 3.11 ke atas).

## Keamanan versi Docker

CV disimpan di Postgres lokal dan hanya dikirim ke API Claude. Tidak ada login. API dan semua port Docker hanya terbuka di 127.0.0.1. Tambahkan login sebelum aplikasi ini dibuka dari perangkat lain.
