import { expect, test } from "bun:test";
import { hariIni, linkAman, tanggalLamar, umurHari } from "../src";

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
