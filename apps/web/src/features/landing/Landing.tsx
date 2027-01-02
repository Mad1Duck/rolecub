/** Halaman perkenalan, tampil di browser sebelum masuk. */
import { NAMA_BURSA } from "@rolecub/core";
import { Button } from "@rolecub/ui";
import { Bell, Check, Download, FileText, Filter, Mail, NotebookPen, PenLine } from "lucide-react";

const MASUK = "/api/v1/akun/masuk";
const RILIS = "https://github.com/Mad1Duck/rolecub/releases";
/** Nama berkasnya harus sama di setiap rilis. */
const UNDUH = `${RILIS}/latest/download/Rolecub-Setup.exe`;

const NAV = [
  ["#fitur", "Fitur"],
  ["#mulai", "Cara mulai"],
  ["#versi", "Web dan Windows"],
  ["#tanya", "Tanya jawab"],
];

const FITUR = [
  { judul: "Hanya yang cocok", teks: "Tentukan posisi, wilayah, dan bentuk kerja. Lowongan yang tidak menerima wilayahmu disingkirkan.", ikon: Filter },
  { judul: "Dinilai dengan CV-mu", teks: "Claude membandingkan CV dengan tiap lowongan, lalu menunjukkan yang sesuai dan yang belum terlihat.", ikon: FileText, windows: true },
  { judul: "Lamaran disiapkan", teks: "Draf surat dan jawaban ditulis dari CV-mu, lalu formulirnya terisi. Kamu yang menekan Kirim.", ikon: PenLine, windows: true },
  { judul: "Catatan di satu tempat", teks: "Lihat yang disimpan, sudah dilamar, sampai interview, lengkap dengan catatanmu.", ikon: NotebookPen },
  { judul: "Balasan ikut tercatat", teks: "Sambungkan Gmail dengan izin baca saja. Balasan perusahaan muncul di lowongannya.", ikon: Mail, windows: true },
  { judul: "Diingatkan follow up", teks: "Tujuh hari tanpa kabar, lowongannya ditandai dan draf follow up bisa langsung dibuat.", ikon: Bell, windows: true },
];

const LANGKAH = [
  ["Masuk dengan Google", "Yang diminta hanya nama dan emailmu, bukan isi akunmu."],
  ["Isi kriteria", "Judul pekerjaan, wilayah, dan bentuk kerja yang kamu cari."],
  ["Pilih dan lamar", "Lowongan baru diambil setiap pagi. Simpan yang menarik, lalu lamar."],
];

const VERSI = [
  { nama: "Di browser", isi: ["Lowongan menurut kriteriamu", "Simpan, ubah tahap, dan tulis catatan", "Bisa dibuka di HP"] },
  { nama: "Aplikasi Windows", isi: ["Semua yang ada di browser", "Nilai kecocokan dan draf lamaran dari CV", "Formulir terisi otomatis dan balasan Gmail"] },
];

const TANYA = [
  ["Lowongannya dari mana?", `Dari halaman karier perusahaan yang memakai Greenhouse, Lever, Ashby, Workable, atau Recruitee, ditambah situs lowongan remote ${NAMA_BURSA}. Hanya yang remote dan berumur paling lama 60 hari. LinkedIn, Indeed, dan Glassdoor tidak termasuk karena melarang pengambilan otomatis.`],
  ["Apakah Rolecub melamar sendiri?", "Tidak. Rolecub mengisi formulir dan menyiapkan draf, tetapi tombol kirim selalu kamu yang menekan."],
  ["CV dan emailku disimpan di mana?", "Di laptopmu, tidak pernah di server Rolecub. Isi CV dikirim ke Claude saat kamu memakai fitur AI, dan beberapa email terakhir saat kamu meminta draf follow up."],
  ["Apakah fitur AI-nya berbayar?", "Rolecub tidak memungut biaya. Menilai lowongan dan menulis draf bisa lewat aplikasi Claude dengan langgananmu, atau lewat API key Claude yang ditagih Anthropic sesuai pemakaian. Tanpa keduanya, fitur lainnya tetap bisa dipakai."],
  ["Bisakah akunku dihapus?", "Bisa, dari menu akun. Kriteria dan catatan lamaranmu di server ikut terhapus."],
];

const KAKI = [
  { judul: "Rolecub", tautan: [["Unduh", UNDUH], ["Cara memasang", `${RILIS}/latest`], ["Riwayat versi", RILIS], ["Kebijakan privasi", "/privasi.html"]] },
  { judul: "Nawasena Labs", tautan: [["nawasena-labs.com", "https://nawasena-labs.com"]] },
];

const bungkus = "mx-auto w-full max-w-5xl px-5";
const besar = "h-11 px-5 text-[15px] lg:h-11";

const Judul = ({ children }: { children: string }) => <h2 className="text-center text-2xl font-bold text-balance sm:text-3xl">{children}</h2>;

const Tombol = () => (
  <div className="flex flex-wrap justify-center gap-3">
    <Button asChild variant="outline" className={besar}>
      <a href={MASUK}><img src="/google.svg" alt="" className="size-5" /> Masuk dengan Google</a>
    </Button>
    <Button asChild variant="outline" className={besar}>
      <a href={UNDUH}><Download /> Unduh untuk Windows</a>
    </Button>
  </div>
);

export default function Landing({ gagal }: { gagal: boolean }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b bg-white">
        <div className={`${bungkus} flex h-16 items-center justify-between gap-4`}>
          <a href="#" className="flex items-center gap-2 text-lg font-bold">
            <img src="/logo.svg" alt="" className="size-8" />
            Rolecub
          </a>
          <nav aria-label="Bagian halaman" className="hidden gap-7 font-medium text-muted md:flex">
            {NAV.map(([href, nama]) => (
              <a key={href} href={href} className="hover:text-ink">
                {nama}
              </a>
            ))}
          </nav>
          <Button asChild>
            <a href={MASUK}>Masuk</a>
          </Button>
        </div>
      </header>

      <main>
        <section className={`${bungkus} pt-16 pb-20 text-center sm:pt-20`}>
          <h1 className="text-3xl leading-tight font-bold sm:text-5xl sm:leading-tight">
            Temukan peranmu.
            <br />
            Lamar dengan berani.
          </h1>
          <p className="mx-auto mt-5 mb-8 max-w-xl text-lg leading-relaxed text-pretty text-muted">Lowongan remote yang disaring menurut kriteriamu, dinilai dengan CV-mu, dan dicatat sampai ada kabar.</p>
          {gagal && <p role="alert" className="mb-4 text-danger">Belum berhasil masuk. Coba lagi.</p>}
          <Tombol />
          <div className="relative mt-14 sm:pr-16 sm:pb-10">
            <img src="/desktop.webp" alt="Daftar lowongan di aplikasi Windows, dengan nilai kecocokan CV dan detail lowongan yang dipilih" width={2400} height={1500} className="hidden h-auto w-full rounded-xl border shadow-xl shadow-ink/5 sm:block" />
            <img src="/hp.webp" alt="Daftar lowongan yang sama di browser HP" width={780} height={1688} className="mx-auto h-auto w-64 rounded-3xl border shadow-xl shadow-ink/10 sm:absolute sm:right-0 sm:bottom-0 sm:w-1/5" />
          </div>
        </section>

        <section id="fitur" className="scroll-mt-16 bg-surface py-20">
          <div className={bungkus}>
            <Judul>Dari mencari sampai dapat kabar</Judul>
            <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FITUR.map(({ judul, teks, ikon: Ikon, windows }) => (
                <li key={judul}>
                  <Ikon aria-hidden className="size-6 text-accent" strokeWidth={1.75} />
                  <h3 className="mt-4 text-base font-bold">{judul}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{teks}</p>
                  {windows && <p className="mt-2 text-[13px] font-medium text-accent">Di aplikasi Windows</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="mulai" className={`${bungkus} scroll-mt-16 py-20`}>
          <Judul>Mulai dalam tiga langkah</Judul>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {LANGKAH.map(([judul, teks], urutan) => (
              <li key={judul} className="text-center">
                <span aria-hidden className="mx-auto flex size-11 items-center justify-center rounded-full bg-accent-soft text-base font-bold text-accent">{urutan + 1}</span>
                <h3 className="mt-4 text-base font-bold">{judul}</h3>
                <p className="mx-auto mt-1.5 max-w-xs text-[15px] leading-relaxed text-muted">{teks}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="versi" className="scroll-mt-16 bg-surface py-20">
          <div className={bungkus}>
            <Judul>Web untuk melihat, Windows untuk melamar</Judul>
            <div className="mx-auto mt-12 grid max-w-3xl gap-5 md:grid-cols-2">
              {VERSI.map(({ nama, isi }) => (
                <div key={nama} className="rounded-xl border bg-white p-6">
                  <h3 className="text-lg font-bold">{nama}</h3>
                  <ul className="mt-4 flex flex-col gap-3 text-[15px]">
                    {isi.map((x) => (
                      <li key={x} className="flex gap-2.5">
                        <Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-accent" /> {x}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mx-auto mt-6 max-w-xl text-center leading-relaxed text-muted">Pemasangnya belum bertanda tangan digital. Kalau Windows menahannya, klik More info, lalu Run anyway.</p>
          </div>
        </section>

        <section id="tanya" className={`${bungkus} scroll-mt-16 py-20`}>
          <Judul>Yang sering ditanyakan</Judul>
          <div className="mx-auto mt-10 max-w-2xl divide-y border-y">
            {TANYA.map(([tanya, jawab]) => (
              <details key={tanya} className="group">
                <summary className="cursor-pointer py-4 text-base font-semibold group-open:text-accent">{tanya}</summary>
                <p className="pb-5 text-[15px] leading-relaxed text-muted">{jawab}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${bungkus} pb-20`}>
          <div className="flex flex-col items-center gap-6 rounded-2xl bg-accent-soft px-6 py-14">
            <Judul>Peranmu berikutnya mulai dari sini</Judul>
            <Tombol />
          </div>
        </section>
      </main>

      <footer className="border-t bg-surface text-muted">
        <div className={`${bungkus} grid gap-10 py-12 sm:grid-cols-4`}>
          <div className="sm:col-span-2">
            <p className="flex items-center gap-2 text-lg font-bold text-ink">
              <img src="/logo.svg" alt="" className="size-7" />
              Rolecub
            </p>
            <p className="mt-3 max-w-xs text-[15px] leading-relaxed">Pencari kerja remote yang menyaring, menilai, dan mencatat lamaranmu.</p>
          </div>
          {KAKI.map(({ judul, tautan }) => (
            <nav key={judul} aria-label={judul}>
              <h2 className="text-[15px] font-bold text-ink">{judul}</h2>
              <ul className="mt-3 flex flex-col gap-3 text-[15px]">
                {tautan.map(([nama, alamat]) => (
                  <li key={nama}>
                    <a href={alamat} className="hover:text-ink">
                      {nama}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="border-t">
          <div className={`${bungkus} flex flex-wrap justify-between gap-x-8 gap-y-2 py-5 text-[13px]`}>
            <p>© 2026 Nawasena Labs</p>
            <p>Tidak berafiliasi dengan Greenhouse, Lever, Ashby, Workable, Recruitee, Himalayas, Jobicy, Remote OK, RemoteJobs.org, Remote First Jobs, atau Google.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
