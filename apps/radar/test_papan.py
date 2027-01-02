import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import bursa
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

    def test_situs_lowongan_disimpan_per_halaman_dan_yang_putus_dicoba_sekali_lagi(self):
        x = {"companyName": "Acme", "title": "Designer", "locationRestrictions": [], "employmentType": "Full Time", "pubDate": 1798700000, "applicationLink": "https://h.test/1?utm_source=api", "description": "<p>Isi</p>"}
        dibuka = []

        def halaman(sistem):
            dibuka.append(sistem)
            if sistem == "himalayas":
                yield [x, {**x, "companyName": "Lain", "applicationLink": "https://h.test/2"}]
            else:
                yield [{"company": "Acme", "position": "Designer", "location": "Worldwide", "date": "2026-12-29T00:00:00Z", "url": "https://r.test/1", "description": ""}]
                if dibuka.count(sistem) == 1:
                    raise OSError("putus")
        atur = {**ATUR, "umum": {**ATUR["umum"], "sumber": ["ashby", "himalayas", "remoteok"]}}
        laporan = []
        with mock.patch.object(bursa, "halaman", halaman), mock.patch.object(radar.sys, "stderr"):
            radar.Pengambil(self.db, atur, "2026-12-31", laporan.append, radar.baris_remote).jalan()
        self.assertEqual(dibuka, ["himalayas", "remoteok", "remoteok"])
        hasil = next(k["hasil"] for k in laporan if "hasil" in k)
        self.assertEqual({(b["perusahaan"], b["sistem"], b["lokasi"], b["bentuk"], b["posting"], b["isi"]) for b in hasil}, {(p, "himalayas", "Worldwide", "full-time", "2026-12-31", "Isi") for p in ("Acme", "Lain")})
        self.assertEqual({(r["sistem"], r["status"], r["jumlah"]) for r in self.db.execute("SELECT * FROM papan WHERE sistem IN ('himalayas','remoteok')")}, {("himalayas", "ok", 2), ("remoteok", "ok", 1)})
        rincian = [k["rincian"] for k in laporan if "rincian" in k]
        keadaan = lambda r: {s["sistem"]: (s["keadaan"], s["lowongan"]) for s in r["sumber"] if "perusahaan" not in s}
        self.assertEqual(keadaan(rincian[0]), {"himalayas": ("menunggu", 0), "remoteok": ("menunggu", 0)})
        self.assertIn({"himalayas": ("jalan", 2), "remoteok": ("menunggu", 0)}, [keadaan(r) for r in rincian])
        self.assertIn(("gagal", 1), [keadaan(r)["remoteok"] for r in rincian])
        self.assertEqual(keadaan(rincian[-1]), {"himalayas": ("selesai", 2), "remoteok": ("selesai", 1)})
        ashby = next(s for s in rincian[-1]["sumber"] if s["sistem"] == "ashby")
        self.assertEqual(rincian[-1]["perusahaan"], {"selesai": min(ashby["perusahaan"], 40), "total": 40})
        self.assertGreater(ashby["perusahaan"], 0)
        self.assertEqual(rincian[-1]["terbaru"][0]["sistem"], "ashby")

    def test_halaman_situs_lowongan(self):
        alamat = []

        def ambil(url):
            alamat.append(url)
            if "remoteok" in url:
                return [{"legal": "x"}, {"position": "T"}]
            if "himalayas" in url:
                return {"jobs": [] if url.endswith("page=3") else [url[-1]]}
            if "remotejobs.org" in url:
                return {"data": [url[-2:]], "pagination": {"has_more": not url.endswith("=50")}}
            if "remotefirst" in url:
                return {"jobs": [] if "page=2" in url else ["b"]}
            return {"jobs": ["a"], "nextCursor": None if "cursor" in url else "k/1"}
        self.assertEqual(list(bursa.halaman("remoteok", ambil)), [[{"position": "T"}]])
        self.assertEqual(list(bursa.halaman("himalayas", ambil)), [["1"], ["2"]])
        self.assertEqual(len(list(bursa.halaman("jobicy", ambil))), 2)
        self.assertTrue(alamat[-1].endswith("&cursor=k/1"))
        self.assertEqual(list(bursa.halaman("remotejobs", ambil)), [["=0"], ["50"]])
        self.assertEqual(len(list(bursa.halaman("remotefirst", ambil))), 6)

    def test_bentuk_isi_remotejobs_dan_remotefirst(self):
        x = {"company": {"name": "A &amp; B"}, "title": "T", "location": "Anywhere in the World", "type": "Contract", "posted_at": "2026-12-30T14:29:56+00:00", "url": "u", "description": "<p>Isi</p>"}
        b = [radar.rapikan("remotejobs", "", {**x, "location_normalization": w}) for w in (None, {"allowed_countries": ["ID", *"ABCDEF"]}, {"work_arrangement": "hybrid"})]
        self.assertEqual([(r["lokasi"], r["remote"]) for r in b], [("Anywhere in the World", True), ("Indonesia dan 6 negara lain", True), ("Anywhere in the World", False)])
        self.assertEqual((b[0]["perusahaan"], b[0]["bentuk"], b[0]["posting"], b[0]["isi"]), ("A & B", "kontrak", "2026-12-30", "Isi"))
        r = radar.rapikan("remotefirst", "", {"company_name": "A", "title": "T", "locations": [], "published_at": "2027-01-01T08:37:16", "url": "u", "description": ""})
        self.assertEqual((r["lokasi"], r["posting"], radar.lokasi_status(r["lokasi"], ["worldwide"])), ("", "2027-01-01", "cek"))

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
