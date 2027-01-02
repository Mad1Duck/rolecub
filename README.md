# Rolecub

> Temukan peranmu. Lamar dengan berani.

Mencari lowongan remote dari Greenhouse, Lever, Ashby, Workable, Recruitee, Himalayas, Jobicy, Remote OK, RemoteJobs.org, dan Remote First Jobs, menyaringnya menurut kriteria tiap orang, dan mencatat lamarannya.

Monorepo Bun:

| Folder | Isi |
| --- | --- |
| `apps/desktop` | Aplikasi Windows (Electron). Bisa dipakai tanpa akun dan tanpa server. |
| `apps/web` | Halaman (React + Vite), dipakai di browser dan di aplikasi desktop. Di browser, yang belum masuk melihat halaman perkenalan. |
| `apps/api` | Server (Hono + hono-forge + Drizzle + Postgres + BullMQ): akun, kriteria, lamaran, dan lowongan bersama. |
| `apps/radar` | Pengambil lowongan di server (Python). |
| `packages/core`, `packages/ui` | Aturan dan tipe bersama; gaya dan komponen bersama. |

Namanya dari *role* (peran) dan *cub* (anak singa): setiap singa pernah jadi anak singa. Mulai dari kecil, temukan peranmu, lalu tumbuh berani. Logonya singa bergaris (`apps/web/public/logo.svg`); maskot anak singa (`maskot.svg`) hanya tampil saat daftar kosong.

## Apa yang disimpan di mana

| Data | Tanpa akun | Dengan akun |
| --- | --- | --- |
| Lowongan | diambil laptop sendiri | diambil server sekali sehari untuk semua orang |
| Kriteria, tahap, catatan lamaran | laptop | server, dan salinannya di laptop |
| CV, API key Claude, penilaian, draf | laptop | tetap hanya di laptop |
| Email lamaran dan izin Gmail | laptop | tetap hanya di laptop |

Browser hanya untuk yang punya akun, tanpa fitur AI dan pengisian formulir.

## Versi desktop

```sh
bun install
cd apps/desktop
bun run start    # bangun lalu buka
bun run test
bun run dist     # pemasang Windows di release/
```

Alamat server akun ditetapkan saat dibangun, dari `ROLECUB_SERVER` di `apps/desktop/.env` (contohnya di `.env.example`). Kosong = tombol akunnya tidak ada.

Untuk merilis versi baru: naikkan `version` di `apps/desktop/package.json`, commit, push, lalu jalankan `bun run rilis` di folder itu. Pemasangnya dibangun dan diunggah ke [Releases](https://github.com/Mad1Duck/rolecub/releases), dan tombol unduh di web mengambil rilis terbaru.

Aplikasi yang terpasang memeriksa rilis baru tiap 4 jam dan mengunduhnya di latar (`src/pembaruan.ts`). Dipasang saat jendelanya tertutup dan tidak ada pekerjaan yang berjalan, saat aplikasinya keluar, atau saat pengguna menekan **Mulai ulang**. Pengguna juga bisa menekan **Cek pembaruan** di panel Akun. Repo rilisnya tertanam di aplikasi, jadi repo itu harus tetap publik dan tidak boleh berganti nama.

- Data di `%APPDATA%\Rolecub`: `rolecub.db` (SQLite), `indeks/` (daftar perusahaan), `akun.json`, dan `akun/<id>/rolecub.db` untuk tiap akun. `ROLECUB_DATA` memakai folder lain, untuk mencoba tanpa menyentuh data asli.
- Akun pertama yang masuk membawa salinan data yang dipakai tanpa akun. Keluar mengembalikan ke data tanpa akun.
- Tanpa akun, lowongan diambil `src/radar` di proses terpisah, tiap pukul 06.00 WIB selama aplikasi menyala atau ada di baki. Dengan akun, `src/langsung.ts` mendengarkan server lewat WebSocket, dan `src/sinkron.ts` menarik lowongan begitu pengambilan di server selesai. Di luar itu disamakan tiap 2 jam, atau tiap 30 menit kalau WebSocket-nya putus. Perubahan tanpa internet dikirim begitu tersambung.
- API key Claude dan token akun dikunci dengan `safeStorage` (akun Windows). Halaman hanya menerima empat karakter terakhir API key.
- Aplikasi Claude bisa disambungkan sebagai pengganti API key (`apps/desktop/src/mcp`). Claude menjalankan `jembatan.cjs`, yang meneruskan panggilan ke Rolecub lewat named pipe bertoken; tidak ada port yang dibuka. Alatnya hanya membaca CV dan lowongan, menyimpan nilai dan draf, memberi bintang, mengubah tahap, mengambil lowongan, mengusulkan kriteria, dan membuka formulir tanpa mengirimnya. Usulan kriteria (`apps/desktop/src/usulan.ts`) hanya dititipkan; yang memberlakukannya pengguna, lewat tombol di panel Kriteria. Tidak ada alat untuk menghapus data, mengubah kriteria langsung, atau membaca email. Sambungannya mati sampai dinyalakan di panel CV. Saat dinyalakan, Rolecub menambah `mcpServers.rolecub` di `claude_desktop_config.json` (aslinya disalin ke `.sebelum-rolecub`), dan menghapusnya lagi saat dimatikan.
- Tombol AI membuka `claude://claude.ai/new?q=…` dengan perintah siap kirim (`Mcp.minta`). Judul dan nama perusahaan tidak ditulis di perintahnya, karena berasal dari luar. Kalau API key juga terpasang, pengguna memilih jalurnya di panel CV.
- Untuk Claude Code, nyalakan sambungannya sekali, lalu di PowerShell jalankan `claude mcp add --scope user rolecub -- node "$env:APPDATA\Rolecub\ekstensi-claude\jembatan.cjs"`.
- PDF CV dikirim ke Claude sekali untuk dijadikan teks (`bacaCv`). Penilaian dan draf memakai teks itu.
- Model Claude dipilih pengguna, terpisah untuk menilai (awalnya Haiku 5.5) dan menulis (awalnya Opus 5.6). Daftar dan harganya ada di `MODEL` (`packages/core/src/ai.ts`); harga di sana perlu diubah kalau Claude mengubahnya. Token tiap panggilan dicatat di tabel `pemakaian`.
- **Isi dengan AI** di Kriteria mengirim permintaan pengguna, isi kolomnya, dan teks CV kalau ada (`usulkanKriteria`). Hasilnya hanya mengisi kolom; pengguna yang menyimpan.
- **Lamar** membuka formulir asli perusahaan di dalam jendela (`src/formulir-jendela.ts`), mengisi kolom yang kosong (`src/isian.ts`), dan memasang CV. Tombol kirim tidak pernah ditekan oleh aplikasi. Sebagian situs mengunggah CV dan menyimpan isian begitu formulirnya terisi, sebelum tombol kirim ditekan.

## Server di laptop

```sh
bun install
bun run docker:dev       # semuanya, lalu buka http://localhost:8088
```

Tanpa Docker untuk API dan web:

```sh
bun run infra:up         # Postgres :5436, Redis :6386
bun run db:migrate
bun run dev              # API :3110, web http://localhost:5178
```

`bun run test` butuh Redis dan Postgres yang sudah termigrasi. `bun run typecheck` memeriksa tipe.

Memperbarui container:

```sh
bun run docker:dev       # API dan web; pekerja tidak disentuh
bun run docker:pekerja   # pekerja; ditolak selagi pengambilan berjalan (--paksa untuk tetap jalan)
```

Perbarui pekerja kalau `apps/radar`, `apps/api/src/infra`, atau skema database berubah.

## Login

Tanpa `GOOGLE_CLIENT_ID`, development memakai **login uji**: isi nama apa saja. Di production login uji tidak ada dan Google wajib diatur.

Cara membuat client Google-nya: [panduan login](apps/api/README.md). Yang diminta hanya nama (`openid profile`), dan yang disimpan hanya nama serta id akun Google.

Aplikasi desktop masuk lewat browser: ia menunggu di port sementara di 127.0.0.1, menerima kode sekali pakai, lalu menukarnya dengan token memakai rahasia yang tidak pernah lewat browser.

## Gmail (desktop)

Tombol **Email** menyambungkan Gmail dengan izin baca saja (`gmail.readonly`). Kodenya di `apps/desktop/src/gmail`.

Rolecub harus didaftarkan sekali ke Google sebelum dibangun: [panduannya](apps/desktop/README.md). Tanpa itu aplikasinya tetap jadi, tetapi Gmail tidak bisa disambungkan.

- Diperiksa tiap 30 menit selama aplikasi menyala, hanya untuk lamaran yang tahapnya Dilamar ke atas. Yang dicari nama perusahaan di pengirim, penerima, dan perihal; katanya bisa diubah per lowongan.
- Jenis emailnya dikenali di laptop dengan pola kalimat (`baca.ts`), tanpa AI. Tahap hanya berubah kalau pengguna menekan tombolnya.
- Setelah 7 hari tanpa kabar, lowongannya ditandai Perlu follow up. Konfirmasi otomatis tidak dihitung sebagai kabar.
- Draf follow up ditulis Claude dari CV, lowongan, dan paling banyak lima email terakhir. Aplikasi tidak bisa mengirim email.
- Panel Email menampilkan 100 email terbaru dari semua lamaran, beserta isinya.
- Project Google berstatus In production tanpa verifikasi: siapa saja bisa menyambung sesudah melewati peringatan Google, paling banyak 100 akun selama umur project. Batas itu hilang sesudah verifikasi restricted scope.

## Pengambilan lowongan di server

Dikerjakan proses terpisah, **pekerja** (`apps/api/src/pekerja.ts`), lewat antrean BullMQ di Redis. Jadwalnya tiap hari pukul 06.00 WIB (`RADAR_JADWAL`); yang terlewat dikejar saat menyala lagi. Yang gagal dicoba lagi sejam kemudian, paling banyak 3 kali. `bun run ambil` memulainya sekarang.

- Yang disimpan semua lowongan remote berumur paling lama 60 hari. Yang cocok untuk tiap orang dihitung saat diminta, jadi mengubah kriteria langsung terlihat.
- Masuk ke database tiap 60 perusahaan. Yang tidak terlihat 30 hari dihapus, kecuali ada yang melacaknya.
- Sampelnya `jumlah_papan` perusahaan, dipilih acak tetapi tetap menurut `benih` di `apps/radar/rolecub.toml`. Kriteria di berkas itu hanya untuk menjalankan `radar.py` sendiri.
- Pengelola (`ADMIN_EMAIL`) bisa menambah perusahaan lewat menu **Akun**, dengan menempel link halaman kariernya. Perusahaan itu selalu ikut diambil, di luar sampel, mulai jadwal berikutnya. [Cara mengaturnya](apps/api/README.md#pengelola-sumber-lowongan).
- Himalayas, Jobicy, Remote OK, RemoteJobs.org, dan Remote First Jobs dibaca lewat API resminya (`apps/radar/bursa.py`). Syaratnya: sumbernya ditautkan, dan tombol lamar memakai link dari API apa adanya. Dari Himalayas dan RemoteJobs.org hanya yang terbuka untuk pelamar di Indonesia. Dari Remote First Jobs 500 yang terbaru, ditambah 500 software dan 500 desain. Lowongan yang juga ada di halaman karier perusahaannya tampil sekali.
- Yang sengaja tidak dipakai: LinkedIn, Indeed, dan Glassdoor (melarang pengambilan otomatis), We Work Remotely (aturan API-nya melarang penyimpanan dan pemakaian untuk layanan pencari kerja), Remotive (melarang lowongannya ditampilkan di balik pendaftaran), Adzuna (perlu lisensi kalau di balik login), 4 Day Week dan Working Nomads (melarang dipakai untuk layanan sejenis), Landing.jobs (`robots.txt`-nya menutup API), Arbeitnow (hampir semuanya di Jerman dan negaranya tidak disebut).
- API Recruitee mewajibkan token milik perusahaan mulai 10 Februari 2027, jadi sumber itu berhenti sendiri (`BERAKHIR`). SmartRecruiters tidak dipakai karena `robots.txt` API-nya melarang bot.
- Pengambilan yang terputus dilanjutkan. Yang terulang paling banyak satu halaman indeks atau 60 perusahaan.

## Deploy

`docker-compose.prod.yml` hanya berisi aplikasinya; Postgres dan Redis dari infra bersama di jaringan `INFRA_NETWORK`.

1. Buat database dan penggunanya di Postgres bersama.
2. Di mesin runner, isi `~/apps/rolecub/.env` menurut `.env.production.example`.
3. Arahkan domain ke VPS, lalu tambahkan di Caddyfile dan muat ulang Caddy:
   ```
   rolecub.domainmu.com {
       reverse_proxy rolecub-web:80
   }
   ```
4. Push ke `development`: `.github/workflows/deploy.yml` membangun, memigrasi, dan menyalakannya. Manual: `bun run docker:prod`.
5. Isi `ROLECUB_SERVER` di `apps/desktop/.env` dengan domain itu, lalu bangun ulang aplikasi desktop.

Repo ini publik, sedangkan deploy-nya berjalan di VPS sendiri. Workflow dari pull request orang luar menunggu persetujuan (Settings > Actions), dan jangan disetujui sebelum isinya dibaca.
