import { expect, test } from "bun:test";
import { hariIni, linkAman, namaSistem, tanggalLamar, tanpaKembar, umurHari } from "../src";

test("tanggal lamar diisi sekali dan dikosongkan bila kembali ke disimpan", () => {
  expect(tanggalLamar("dilamar", null, "2026-12-30")).toBe("2026-12-30");
  expect(tanggalLamar("interview", "2026-12-01", "2026-12-30")).toBe("2026-12-01");
  expect(tanggalLamar("disimpan", "2026-12-01", "2026-12-30")).toBeNull();
});

test("hari memakai WIB, umur, dan link", () => {
  expect(hariIni(new Date("2026-12-29T17:30:00Z"))).toBe("2026-12-30");
  expect(umurHari("2026-12-01", "2026-12-30")).toBe(29);
  expect(linkAman("https://a.test")).toBe(true);
  expect(linkAman("javascript:alert(1)")).toBe(false);
});

test("lowongan kembar: halaman karier didahulukan, yang dilacak tetap ada", () => {
  const b = (id: string, sistem: string, perusahaan: string, judul = "Backend Engineer", lamaran: any = null) => ({ id, sistem, perusahaan, judul, lamaran });
  const id = (...x: ReturnType<typeof b>[]) => tanpaKembar(x).map((y) => y.id);
  expect(id(b("1", "himalayas", "Acme Labs, Inc."), b("2", "ashby", "acme-labs"), b("3", "remoteok", "Acme Labs"))).toEqual(["2"]);
  expect(id(b("1", "remoteok", "Acme"), b("2", "himalayas", "Acme"), b("3", "himalayas", "Acme", "Designer"))).toEqual(["2", "3"]);
  expect(id(b("1", "jobicy", "Acme", undefined, { tahap: "dilamar" }), b("2", "lever", "acme"), b("3", "lever", "acme"))).toEqual(["1", "2", "3"]);
  expect([namaSistem("remoteok"), namaSistem("lever-eu")]).toEqual(["Remote OK", "Lever"]);
});
