/** Menyeragamkan lowongan dari tiap sistem. Saringannya di @rolecub/core. */
import { ada, type Bentuk, type Bursa, kata } from "@rolecub/core";
import { decodeHTML } from "entities";
import type { Sistem } from "./papan";

export type Mentah = { judul: string; lokasi: string; remote: boolean; bentuk: Bentuk | ""; posting: string; tenggat: string; link: string; isi: string };
/** Dari situs lowongan: perusahaannya berbeda-beda. */
export type MentahBursa = Mentah & { perusahaan: string };

/** Buang spasi berlebih; paling banyak satu baris kosong, dan poin-poin berurutan tanpa baris kosong. */
export const rapat = (teks?: string | null) =>
  (teks ?? "")
    .split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/)
    .map((b) => b.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .replace(/^•\s*$\n?/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^(•.*)\n\n(?=•)/gm, "$1\n")
    .trim();

/** HTML menjadi teks dengan paragraf dan poin yang tetap terpisah. */
export function polos(html?: string | null) {
  let h = html ?? "";
  if (!h.includes("<")) h = decodeHTML(h); // Greenhouse mengirim HTML yang di-escape
  const t = h
    .replace(/<(script|style)\b.*?<\/\1>/gis, " ")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^>]*>\s*(?:<(?:p|div|span)\b[^>]*>\s*)*/gi, "\n• ")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/?(p|div|h[1-6]|ul|ol|table|tr|section|blockquote|hr)\b[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return rapat(decodeHTML(t));
}

const KATA_BENTUK: Record<Bentuk, string> = {
  kontrak: "contract(?:or)?|freelance|temporary|temp|fixed[ -]term",
  "part-time": "part[ -]?time",
  magang: "intern(?:ship)?",
  "full-time": "full[ -]?time|permanent",
};
const POLA_BENTUK = Object.entries(KATA_BENTUK).map(([bentuk, k]) => [bentuk as Bentuk, new RegExp(`^(?:(?:remote )?(?:\\d+[ -]?months? )?(?:${k})(?: (?:role|position|basis|only|to hire|contract|\\d+[ -]?months?|remote))*)$`, "i")] as const);

/** Bentuk kerja dari judul, hanya kalau berdiri sendiri: "Engineer (Contract)" ya, "Smart Contract Engineer" tidak. */
export function bentukJudul(judul: string): Bentuk | "" {
  for (const bagian of judul.split(/[()[\],|/:–—]|\s-\s/)) for (const [bentuk, pola] of POLA_BENTUK) if (pola.test(bagian.trim())) return bentuk;
  return "";
}

const JENIS: [string, Bentuk][] = [
  [" intern", "magang"], [" part time ", "part-time"], [" parttime ", "part-time"], [" contract", "kontrak"], [" temporary ", "kontrak"],
  [" freelance ", "kontrak"], [" full time ", "full-time"], [" fulltime ", "full-time"], [" permanent ", "full-time"],
];
const jenis = (teks?: string | null) => JENIS.find(([pola]) => kata(teks).includes(pola))?.[1] ?? "";
const BENTUK_ASHBY: Record<string, Bentuk> = { FullTime: "full-time", PartTime: "part-time", Contract: "kontrak", Temporary: "kontrak", Intern: "magang" };

function wajib(x: unknown, nama: string): string {
  if (typeof x !== "string") throw new Error(`${nama} tidak ada`);
  return x;
}

/** "Kota, Negara" tiap lokasi, tanpa yang kembar. */
const tempat = (lokasi?: any[] | null) => [...new Set((lokasi ?? []).map((t) => [t.city, t.country].filter(Boolean).join(", ")).filter(Boolean))].join("; ");

/** Lowongan dari satu jawaban. Workable mengirim satu baris per lokasi untuk lowongan yang sama; di sini digabung. */
export function daftarMentah(sistem: Sistem, d: any): unknown[] {
  if (Array.isArray(d)) return d;
  const semua: any[] = (sistem === "recruitee" ? d.offers : d.jobs) ?? [];
  if (sistem !== "workable") return semua;
  const unik = new Map<string, any>();
  for (const x of semua) {
    const lama = unik.get(x.url);
    if (lama) lama.locations.push(...(x.locations ?? []));
    else unik.set(x.url, { ...x, locations: [...(x.locations ?? [])] });
  }
  return [...unik.values()];
}

function baca(sistem: Sistem, x: any): Mentah | null {
  if (sistem === "greenhouse") {
    const lokasi = x.location?.name || "";
    return {
      judul: wajib(x.title, "title"), lokasi, remote: ada(["remote", "home based", "anywhere", "worldwide"], lokasi), bentuk: "",
      posting: (x.first_published || "").slice(0, 10), tenggat: (x.application_deadline || "").slice(0, 10), link: wajib(x.absolute_url, "absolute_url"), isi: polos(x.content),
    };
  }
  if (sistem === "ashby") {
    if (x.isListed === false) return null;
    const lokasi = [...new Set([x.location, ...(x.secondaryLocations || []).map((s: any) => s.location)].filter(Boolean))].join("; ");
    return {
      // isRemote juga benar untuk hybrid, jadi hanya dipakai kalau workplaceType kosong
      judul: wajib(x.title, "title"), lokasi, remote: (x.workplaceType || (x.isRemote ? "Remote" : "")) === "Remote", bentuk: BENTUK_ASHBY[x.employmentType] ?? "",
      posting: (x.publishedAt || "").slice(0, 10), tenggat: "", link: wajib(x.jobUrl, "jobUrl"), isi: rapat(x.descriptionPlain),
    };
  }
  if (sistem === "workable")
    return {
      judul: wajib(x.title, "title"), lokasi: tempat(x.locations), remote: x.telecommuting === true, bentuk: jenis(x.employment_type),
      posting: (x.published_on || "").slice(0, 10), tenggat: "", link: wajib(x.url, "url"), isi: polos(x.description),
    };
  if (sistem === "recruitee")
    return {
      judul: wajib(x.title, "title"), lokasi: tempat(x.locations) || x.location || "", remote: x.remote === true, bentuk: jenis(x.employment_type_code),
      posting: (x.published_at || "").slice(0, 10), tenggat: (x.close_at || "").slice(0, 10), link: wajib(x.careers_url, "careers_url"),
      isi: rapat(`${polos(x.description)}\n\n${polos(x.requirements)}`),
    };
  const c = x.categories || {};
  const bagian = (x.lists || []).map((s: any) => `${s.text || ""}\n${polos(s.content)}`);
  return {
    judul: wajib(x.text, "text"), lokasi: (c.allLocations?.length ? c.allLocations : [c.location || ""]).join("; "), remote: x.workplaceType === "remote", bentuk: jenis(c.commitment),
    posting: x.createdAt ? new Date(x.createdAt).toISOString().slice(0, 10) : "", tenggat: "", link: wajib(x.hostedUrl, "hostedUrl"),
    isi: rapat([x.descriptionPlain || "", ...bagian, x.additionalPlain || ""].join("\n\n")),
  };
}

/** Satu lowongan dalam bentuk yang sama untuk semua sistem. null kalau tidak ditampilkan perusahaannya. */
export function rapikan(sistem: Sistem, x: unknown): Mentah | null {
  const b = baca(sistem, x);
  return b && { ...b, bentuk: b.bentuk || bentukJudul(b.judul) };
}

/** Negara yang boleh melamar. Daftarnya bisa puluhan, dan yang diambil selalu terbuka untuk Indonesia. */
const negara = (n: string[]) => (!n.length ? "Worldwide" : n.length > 6 && n.includes("Indonesia") ? `Indonesia dan ${n.length - 1} negara lain` : n.join(", "));
const hariDari = (detik: number) => new Date(detik * 1000).toISOString().slice(0, 10);
const baris = (teks?: string | null) => rapat(decodeHTML(teks ?? "").replace(/\s+/g, " "));

function bacaBursa(sistem: Bursa, x: any): MentahBursa {
  if (sistem === "himalayas")
    return {
      perusahaan: wajib(x.companyName, "companyName"), judul: wajib(x.title, "title"), lokasi: negara(x.locationRestrictions ?? []), remote: true, bentuk: jenis(x.employmentType),
      posting: hariDari(x.pubDate), tenggat: "", link: wajib(x.applicationLink, "applicationLink"), isi: polos(x.description),
    };
  if (sistem === "jobicy")
    return {
      perusahaan: baris(wajib(x.companyName, "companyName")), judul: baris(wajib(x.jobTitle, "jobTitle")), lokasi: baris(x.jobGeo), remote: true, bentuk: jenis((x.jobType ?? []).join(" ")),
      posting: (x.pubDate || "").slice(0, 10), tenggat: "", link: wajib(x.url, "url"), isi: polos(x.jobDescription),
    };
  if (sistem === "remotejobs") {
    const w = x.location_normalization ?? {};
    const n: string[] = w.allowed_countries ?? [];
    return {
      perusahaan: baris(wajib(x.company?.name, "company")), judul: baris(wajib(x.title, "title")), lokasi: n.length > 6 && n.includes("ID") ? `Indonesia dan ${n.length - 1} negara lain` : baris(x.location),
      remote: !["hybrid", "onsite"].includes(w.work_arrangement), bentuk: jenis(x.type), posting: (x.posted_at || "").slice(0, 10), tenggat: "", link: wajib(x.url, "url"), isi: polos(x.description),
    };
  }
  if (sistem === "remotefirst")
    return {
      // lokasi kosong berarti tidak diketahui, bukan seluruh dunia
      perusahaan: baris(wajib(x.company_name, "company_name")), judul: baris(wajib(x.title, "title")), lokasi: (x.locations ?? []).join(", "), remote: true, bentuk: "",
      posting: (x.published_at || "").slice(0, 10), tenggat: "", link: wajib(x.url, "url"), isi: polos(x.description),
    };
  return {
    perusahaan: baris(wajib(x.company, "company")), judul: baris(wajib(x.position, "position")), lokasi: baris(x.location), remote: true, bentuk: "",
    posting: (x.date || "").slice(0, 10), tenggat: "", link: wajib(x.url, "url"), isi: polos(x.description),
  };
}

export function rapikanBursa(sistem: Bursa, x: unknown): MentahBursa {
  const b = bacaBursa(sistem, x);
  return { ...b, bentuk: b.bentuk || bentukJudul(b.judul) };
}
