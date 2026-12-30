/** Mengisi formulir perusahaan. Dijalankan di dalam halamannya, dan tidak pernah menekan tombol kirim. */
import type { Draf } from "@rolecub/core";
import type { Kontak } from "./ai/claude";

/** `kolom` = id atau name kolomnya. */
export type Isian = { kolom: string[]; isi: string[] };
export type HasilIsi = { terisi: number; kosong: string[] };

/** Dari bahan lamaran yang sudah diperiksa pengguna; sisanya dari kontak di CV. */
export function susunIsian(draf: Draf | null, kontak: Kontak | null): Isian[] {
  const isian: Isian[] = [];
  const tambah = (kolom: string[], isi?: string) => isi?.trim() && isian.push({ kolom, isi: [isi.trim()] });
  for (const j of draf?.jawaban ?? []) if (j.kolom && j.isi.trim()) isian.push({ kolom: [j.kolom], isi: j.banyak ? j.isi.split("\n").filter(Boolean) : [j.isi.trim()] });
  if (kontak) {
    // kolom yang sudah dijawab di draf menang; di halaman, kolom yang sudah terisi tidak ditimpa
    tambah(["first_name", "firstname"], kontak.depan);
    tambah(["last_name", "lastname"], kontak.belakang);
    tambah(["name", "_systemfield_name", "candidate.name"], `${kontak.depan} ${kontak.belakang}`);
    tambah(["email", "_systemfield_email", "candidate.email"], kontak.email);
    tambah(["country"], kontak.negara);
    tambah(["phone", "candidate.phone"], kontak.telepon);
    tambah(["urls[LinkedIn]"], kontak.linkedin);
    tambah(/github\.com/i.test(kontak.situs) ? ["urls[GitHub]", "urls[Github]"] : ["urls[Portfolio]", "urls[Portfolio / Other]", "urls[Other Website]", "urls[Other]"], kontak.situs);
  }
  if (draf?.surat) tambah(["cover_letter_text", "comments", "cover_letter"], draf.surat);
  return isian;
}

/** Berdiri sendiri: isinya dikirim sebagai teks ke halaman lain, jadi tidak boleh memakai apa pun dari luar fungsi ini. */
export async function isiHalaman(isian: Isian[]): Promise<HasilIsi> {
  type Kolom = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  const jeda = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const rapi = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  const cari = (nama: string) => (document.getElementById(nama) ?? document.getElementsByName(nama)[0]) as Kolom | undefined;
  const bungkus = (el: Element) => el.closest(".select__container, .select-shell, .field-wrapper, .application-question") ?? el.parentElement!;
  const pilihan = (el: Element) => el.getAttribute("role") === "combobox";
  const terpilih = (el: Element) => !!el.closest(".select__control")?.querySelector(".select__single-value, .select__multi-value");
  const tandai = (el: Element, ya: boolean) => {
    const sasaran = (el.closest(".select__control, .input-wrapper") ?? el) as HTMLElement;
    // !important: react-select mematikan outline-nya sendiri
    if (ya) sasaran.style.setProperty("outline", "2px solid #e0a030", "important");
    else sasaran.style.removeProperty("outline");
  };
  const tulis = (el: HTMLInputElement | HTMLTextAreaElement, isi: string) => {
    // lewat setter aslinya, supaya React di halaman itu ikut mencatat
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, isi);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  };
  const pilih = async (el: Kolom, isi: string) => {
    const kendali = el.closest(".select__control");
    if (!kendali) return false;
    (el as HTMLInputElement).focus();
    // selagi jendela lain yang aktif, browser tidak mengabarkan fokus dan menunya tidak mau terbuka
    if (!document.hasFocus()) el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    // Greenhouse membuka menunya saat tombol dilepas, react-select biasa saat ditekan
    for (const jenis of ["mousedown", "mouseup"]) kendali.dispatchEvent(new MouseEvent(jenis, { bubbles: true, cancelable: true, button: 0 }));
    for (let i = 0; i < 15; i++) {
      await jeda(100);
      const daftar = document.getElementById(el.getAttribute("aria-controls") ?? "") ?? bungkus(el);
      const semua = [...daftar.querySelectorAll<HTMLElement>("[role=option]")];
      // pilihan negara ditulis bersama kode teleponnya, misalnya "Indonesia +62"
      const cocok = semua.find((o) => rapi(o.innerText) === rapi(isi)) ?? (el.id === "country" ? semua.find((o) => rapi(o.innerText).replace(/\s*\+\d+$/, "") === rapi(isi)) : undefined);
      if (cocok) {
        cocok.click();
        await jeda(80);
        break;
      }
      if (semua.length) break;
    }
    el.blur();
    if (!document.hasFocus()) el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    return terpilih(el);
  };

  // surat lamaran di Greenhouse baru punya kolom teks setelah "Enter manually" ditekan
  if (document.getElementById("cover_letter") && !document.getElementById("cover_letter_text") && isian.some((i) => i.kolom.includes("cover_letter_text"))) {
    let induk = document.getElementById("cover_letter")!.parentElement;
    for (let i = 0; induk && i < 6; i++, induk = induk.parentElement) {
      const tombol = [...induk.querySelectorAll("button")].find((b) => b.type === "button" && /enter manually/i.test(b.innerText));
      if (tombol) {
        tombol.click();
        await jeda(200);
        break;
      }
    }
  }

  let terisi = 0;
  for (const { kolom, isi } of isian) {
    const el = kolom.map(cari).find(Boolean);
    if (!el || (el as HTMLInputElement).disabled) continue;
    if (pilihan(el)) {
      if (terpilih(el)) continue;
      let ada = false;
      for (const satu of isi) ada = (await pilih(el, satu)) || ada;
      if (ada) terisi++;
    } else if (el instanceof HTMLSelectElement) {
      const cocok = [...el.options].find((o) => rapi(o.text) === rapi(isi[0]));
      if (!cocok || el.value === cocok.value) continue;
      el.value = cocok.value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      terisi++;
    } else if (["text", "email", "tel", "url", "number", "textarea", "search"].includes(el.type) && !el.value.trim()) {
      tulis(el, isi.join("\n"));
      if (el.value.trim()) terisi++;
    }
  }
  await jeda(150);

  const kosong: string[] = [];
  for (const el of document.querySelectorAll<Kolom>("input, textarea, select")) {
    if (!(el.required || el.getAttribute("aria-required") === "true") || ["hidden", "file", "submit", "button", "checkbox", "radio"].includes(el.type)) continue;
    const label = rapi((el.labels?.[0] as HTMLElement | undefined)?.innerText ?? el.getAttribute("aria-label")).replace(/\s*[*✱]$/, "");
    // kolom bayangan milik pemilih react-select tidak punya label
    if (!label || !el.getClientRects().length) continue;
    const belum = pilihan(el) ? !terpilih(el) : !el.value.trim();
    tandai(el, belum);
    if (belum) kosong.push(label);
  }
  window.scrollTo(0, 0);
  return { terisi, kosong };
}
