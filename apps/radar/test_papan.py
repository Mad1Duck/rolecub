import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import papan
import radar

ATUR = {"umum": {"sumber": ["greenhouse", "ashby"], "jumlah_papan": 40, "benih": 1, "abaikan_perusahaan": ["Buang"]},
        "pencarian": [{"nama": "x", "judul": ["designer"], "judul_dikecualikan": [], "bentuk": ["full-time"], "menerima": ["global"], "umur_maksimal_hari": 30}]}
HARI = "2026-12-30"


def lowongan(sistem, nama):
    return {"judul": "Designer", "lokasi": "Remote, Global", "remote": True, "bentuk": "", "posting": "2026-12-20", "tenggat": "", "link": f"https://x.test/{sistem}/{nama}", "isi": "isi"}


class Cicil(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.data = Path(d.name)
        self.diminta, self.diambil, self.mati = [], [], set()
        for sasaran, nama, ganti in ((papan, "DATA", self.data), (radar, "DATA", self.data), (papan, "get", self.get), (radar, "ambil", self.ambil), (papan.time, "sleep", lambda _: None)):
            p = mock.patch.object(sasaran, nama, ganti)
            p.start()
            self.addCleanup(p.stop)
        self.db = radar.buka_db(":memory:")
        self.addCleanup(self.db.close)

    def get(self, url, coba=5):
        if url.endswith("collinfo.json"):
            return json.dumps([{"id": "BARU"}])
        host = url.split("url=")[1].split("/*")[0]
        if "showNumPages" in url:
            return json.dumps({"pages": 2 if host in ("boards.greenhouse.io", "jobs.ashbyhq.com") else 0})
        halaman = f"{host}_{url.rsplit('=', 1)[1]}"
        self.diminta.append(halaman)
        if halaman in self.mati:
            raise OSError("putus")
        return "\n".join(json.dumps({"url": f"https://{host}/p{halaman[-1]}x{i}/1"}) for i in range(50))

    def ambil(self, tugas):
        self.diambil.append(tugas)
        return *tugas, "ok", [lowongan(*tugas)]

    def jalan(self, tambahan=(), hari=HARI):
        laporan = []
        gagal = radar.Pengambil(self.db, ATUR, hari, laporan.append, tambahan=tambahan).jalan()
        return laporan, gagal

    def test_hasil_datang_sebelum_daftar_lengkap_dan_sampelnya_tetap(self):
        laporan, gagal = self.jalan()
        self.assertEqual(gagal, [])
        pertama = next(i for i, x in enumerate(laporan) if "hasil" in x)
        lengkap = next(i for i, x in enumerate(laporan) if x.get("kemajuan", "").startswith("Mendata perusahaan: 4 dari 4"))
        self.assertLess(pertama, lengkap)
        # sampel akhir = papan dengan prioritas terkecil dari semua situs, semuanya terambil dan tidak ada yang dua kali
        self.assertLessEqual({t for t in radar.dikenal(ATUR["umum"])[:40]}, set(self.diambil))
        self.assertEqual({s for s, _ in self.diambil}, {"greenhouse", "ashby"})
        self.assertEqual(len(self.diambil), len(set(self.diambil)))

    def test_tambahan_selalu_diambil_lebih_dulu(self):
        # sistem di luar `sumber` dan perusahaan yang diabaikan juga boleh; yang tidak dikenal dilewati
        tambahan = [["lever", "Acme"], ["ashby", "Buang"], ["linkedin", "x"], ["recruitee", "a"]]
        self.jalan(tambahan, "2027-02-10")
        self.assertEqual(self.diambil[:2], [("lever", "Acme"), ("ashby", "Buang")])
        self.assertLessEqual({s for s, _ in self.diambil}, {"lever", "ashby", "greenhouse"})
        self.assertEqual(len(self.diambil), len(set(self.diambil)))

    def test_dilanjutkan_tanpa_mengulang(self):
        self.mati = {"jobs.ashbyhq.com_1"}
        _, gagal = self.jalan()
        self.assertEqual(len(gagal), 1)
        self.mati, self.diminta, sebelum = set(), [], list(self.diambil)
        self.assertEqual(self.jalan()[1], [])
        self.assertEqual(self.diminta, ["jobs.ashbyhq.com_1"])
        self.assertEqual(len(self.diambil), len(set(self.diambil)))
        self.assertEqual(self.diambil[:len(sebelum)], sebelum)

    def test_indeks_mati_memakai_daftar_lama(self):
        (self.data / "cc_LAMA").mkdir()
        (self.data / "cc_LAMA" / "a_0.txt").write_text("ashby\tSatu\nashby\tbuang", encoding="utf-8")
        with mock.patch.object(papan, "get", side_effect=OSError("putus")):
            laporan, gagal = self.jalan()
        self.assertEqual(self.diambil, [("ashby", "Satu")])
        self.assertEqual(len(gagal), 1)
        self.assertEqual(laporan[1]["hasil"][0]["perusahaan"], "Satu")

    def test_internet_mati_tidak_dianggap_nol_lowongan(self):
        with mock.patch.object(radar, "ambil", lambda t: (*t, "URLError", [])), self.assertRaises(SystemExit):
            self.jalan()


if __name__ == "__main__":
    unittest.main()
