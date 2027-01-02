/** Halaman karier perusahaan ("papan") di sistem rekrutmen yang bisa dibaca. Salinan Python-nya di apps/radar/papan.py dan radar.py. */
export const API = {
  greenhouse: "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
  lever: "https://api.lever.co/v0/postings/{}?mode=json",
  "lever-eu": "https://api.eu.lever.co/v0/postings/{}?mode=json",
  ashby: "https://api.ashbyhq.com/posting-api/job-board/{}",
  workable: "https://apply.workable.com/api/v1/widget/accounts/{}?details=true",
  recruitee: "https://{}.recruitee.com/api/offers/",
} as const;
export type Sistem = keyof typeof API;
export const NAMA_SISTEM: Record<Sistem, string> = { greenhouse: "Greenhouse", lever: "Lever", "lever-eu": "Lever", ashby: "Ashby", workable: "Workable", recruitee: "Recruitee" };
/** Situs lowongan yang memuat banyak perusahaan. Syarat API-nya: sumbernya disebut dengan tautan ke alamat ini. Yang di atas didahulukan kalau lowongannya kembar. */
export const BURSA = {
  himalayas: { nama: "Himalayas", alamat: "https://himalayas.app/" },
  jobicy: { nama: "Jobicy", alamat: "https://jobicy.com/" },
  remoteok: { nama: "Remote OK", alamat: "https://remoteok.com/" },
  remotejobs: { nama: "RemoteJobs.org", alamat: "https://remotejobs.org/" },
  remotefirst: { nama: "Remote First Jobs", alamat: "https://remotefirstjobs.com/" },
} as const;
export type Bursa = keyof typeof BURSA;
export const bursaDari = (sistem: string) => (Object.hasOwn(BURSA, sistem) ? BURSA[sistem as Bursa] : undefined);
/** "Himalayas, Jobicy, dan Remote OK" */
export const NAMA_BURSA = new Intl.ListFormat("id").format(Object.values(BURSA).map((b) => b.nama));
export const namaSistem = (sistem: string) => NAMA_SISTEM[sistem as Sistem] ?? bursaDari(sistem)?.nama ?? sistem;
/** Mulai tanggal ini Recruitee mewajibkan token milik perusahaannya: https://docs.recruitee.com/reference/authentication-1 */
export const BERAKHIR: Partial<Record<Sistem, string>> = { recruitee: "2027-02-10" };
export type Papan = readonly [sistem: Sistem, nama: string];

export const alamatApi = ([sistem, nama]: Papan) => API[sistem].replace("{}", encodeURIComponent(nama));

const HALAMAN: Record<Sistem, string> = {
  greenhouse: "https://job-boards.greenhouse.io/{}",
  lever: "https://jobs.lever.co/{}",
  "lever-eu": "https://jobs.eu.lever.co/{}",
  ashby: "https://jobs.ashbyhq.com/{}",
  workable: "https://apply.workable.com/{}/",
  recruitee: "https://{}.recruitee.com/",
};
/** Halaman karier yang bisa dibuka di browser. */
export const halamanKarier = (sistem: string, nama: string) => (Object.hasOwn(HALAMAN, sistem) ? HALAMAN[sistem as Sistem].replace("{}", encodeURIComponent(nama)) : undefined);

export const SITUS: Record<string, Sistem> = {
  "boards.greenhouse.io": "greenhouse",
  "job-boards.greenhouse.io": "greenhouse",
  "jobs.lever.co": "lever",
  "jobs.eu.lever.co": "lever-eu",
  "jobs.ashbyhq.com": "ashby",
  "apply.workable.com": "workable",
  "recruitee.com": "recruitee",
};
/** Tiap perusahaan punya subdomain sendiri. */
export const SUBDOMAIN = new Set(["recruitee.com"]);
const BUKAN_SUBDOMAIN = new Set(["www", "app", "api", "docs", "support", "help", "blog"]);
const BUKAN = new Set(["embed", "robots.txt", "favicon.ico", "api", "static", "assets", "_next", "sitemap.xml", "users", "v1", ""]);

/** Papan dari satu alamat, atau null kalau bukan halaman perusahaan. */
export function papanDari(alamat: string): Papan | null {
  try {
    const u = new URL(alamat);
    const [sub = "", ...sisa] = u.hostname.split(".");
    const induk = sisa.join(".");
    if (SUBDOMAIN.has(induk)) return BUKAN_SUBDOMAIN.has(sub) || !/^[a-z0-9-]{2,63}$/.test(sub) ? null : [SITUS[induk]!, sub];
    const sistem = SUBDOMAIN.has(u.hostname) ? undefined : SITUS[u.hostname];
    if (!sistem) return null;
    let nama = decodeURIComponent(u.pathname.split("/")[1] ?? "").trim();
    if (nama === "embed") nama = (u.searchParams.get("for") ?? "").trim();
    return BUKAN.has(nama.toLowerCase()) || !/^[\p{L}\p{N}_ .&+'-]{2,80}$/u.test(nama) ? null : [sistem, nama];
  } catch {
    return null;
  }
}

/** Perusahaan yang ditambahkan pengelola, selalu ikut diambil di luar sampel acak. */
export type Sumber = { sistem: Sistem; papan: string; dibuat: string };
export const SUMBER_MAKS = 200;
