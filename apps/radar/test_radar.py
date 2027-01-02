import datetime as dt
import http.client
import pathlib
import tempfile
import unittest
from unittest import mock

import papan
import radar as r

HARI = dt.date(2026, 12, 28)
P = {"nama": "x", "judul": ["product designer"], "judul_dikecualikan": ["intern"], "bentuk": ["full-time"], "menerima": ["apac", "asia", "global"], "umur_maksimal_hari": 30}
B = {"judul": "Senior Product Designer", "posting": "2026-12-20", "remote": True, "bentuk": "full-time", "lokasi": "Remote, Global"}


class Saring(unittest.TestCase):
    def s(self, **k):
        return r.saring({**B, **k}, P, HARI)

    def test_tahap(self):
        self.assertEqual(self.s(), (5, "cocok"))
        self.assertEqual(self.s(judul="Product Designer Intern")[0], 0)
        self.assertEqual(self.s(judul="Internal Tools Product Designer")[0], 5)
        self.assertEqual(self.s(posting="2026-11-28")[0], 5)
        self.assertEqual(self.s(posting="2026-11-27")[0], 1)
        self.assertEqual(self.s(posting="")[0], 1)
        self.assertEqual(self.s(remote=False)[0], 2)
        self.assertEqual(self.s(bentuk="kontrak")[0], 3)
        self.assertEqual(self.s(bentuk="")[0], 5)

    def test_lokasi(self):
        for l, h in {"Malaysia": "gugur", "Remote - Southeast Asia": "cocok", "Remote": "cek", "": "cek", "Remote (US)": "gugur", "APAC; London": "cocok", "Globality HQ": "gugur"}.items():
            self.assertEqual(r.lokasi_status(l, P["menerima"]), h, l)


class Remote(unittest.TestCase):
    def test_tanpa_kriteria(self):
        b = {**B, "judul": "Accountant", "bentuk": "kontrak", "lokasi": "Remote (US)", "papan": "a", "sistem": "lever", "tenggat": "", "pertama": "x", "terakhir": "x", "link": "https://a.test/1", "isi": ""}
        lolos = lambda **k: len(r.baris_remote(None, [{**b, **k}], HARI.isoformat()))
        self.assertEqual((lolos(), lolos(remote=0), lolos(posting=""), lolos(posting="2026-10-28"), lolos(link="javascript:x")), (1, 0, 0, 0, 0))
        self.assertEqual(lolos(posting="2026-10-29"), 1)


class Rapikan(unittest.TestCase):
    def test_tiga_sistem(self):
        g = r.rapikan("greenhouse", "a", {"title": "T", "location": {"name": "Remote - APAC"}, "first_published": "2026-12-01T01:00:00-05:00", "absolute_url": "u", "content": "&lt;p&gt;UTC &amp;amp; +7&lt;/p&gt;"})
        self.assertEqual((g["remote"], g["posting"], g["isi"], g["tenggat"]), (True, "2026-12-01", "UTC & +7", ""))
        x = {"title": "T", "location": "Berlin", "secondaryLocations": [{"location": "APAC"}], "jobUrl": "u", "isRemote": True, "workplaceType": "Hybrid", "employmentType": "Contract"}
        a = r.rapikan("ashby", "a", x)
        self.assertEqual((a["remote"], a["lokasi"], a["bentuk"]), (False, "Berlin; APAC", "kontrak"))
        self.assertIsNone(r.rapikan("ashby", "a", {**x, "isListed": False}))
        l = r.rapikan("lever", "a", {"text": "T", "categories": {"commitment": "Regular Full Time (Salary)", "location": "X"}, "workplaceType": "remote", "createdAt": 1788199939703, "hostedUrl": "u"})
        self.assertEqual((l["remote"], l["bentuk"], l["posting"]), (True, "full-time", "2026-08-31"))

    def test_workable_menggabungkan_lokasi(self):
        x = {"title": "T", "url": "u", "employment_type": "Contract", "telecommuting": True, "published_on": "2026-12-08", "description": "<p>Isi</p>"}
        m = r.daftar_mentah("workable", {"jobs": [{**x, "locations": [{"city": "", "country": "Mexico"}]}, {**x, "locations": [{"city": "Jakarta", "country": "Indonesia"}]}, {**x, "url": "v", "telecommuting": False, "locations": None}]})
        a, b = (r.rapikan("workable", "a", y) for y in m)
        self.assertEqual((a["lokasi"], a["remote"], a["bentuk"], a["posting"], a["isi"]), ("Mexico; Jakarta, Indonesia", True, "kontrak", "2026-12-08", "Isi"))
        self.assertEqual((b["link"], b["lokasi"], b["remote"]), ("v", "", False))

    def test_recruitee(self):
        x = {"title": "T", "careers_url": "u", "employment_type_code": "parttime_permanent", "remote": True, "published_at": "2026-12-15 10:26:39 UTC", "close_at": None,
             "locations": [{"city": "Paris", "country": "France"}] * 2, "description": "<p>Satu</p>", "requirements": "<ul><li>Dua</li></ul>"}
        a = r.rapikan("recruitee", "a", r.daftar_mentah("recruitee", {"offers": [x]})[0])
        self.assertEqual((a["lokasi"], a["remote"], a["bentuk"], a["posting"], a["tenggat"], a["isi"]), ("Paris, France", True, "part-time", "2026-12-15", "", "Satu\n\n• Dua"))

    def test_recruitee_berhenti_sendiri(self):
        u = {"sumber": ["recruitee", "ashby"], "benih": 1, "abaikan_perusahaan": []}
        with mock.patch.object(papan, "daftar", lambda: [("recruitee", "a"), ("ashby", "b")]):
            self.assertEqual([len(r.dikenal(u, h)) for h in ("2027-02-09", "2027-02-10")], [2, 1])

    def test_alamat_papan(self):
        for u, h in {"https://jobs.lever.co/acme/123": ("lever", "acme"), "https://boards.greenhouse.io/embed/job_board?for=acme": ("greenhouse", "acme"),
                     "https://jobs.ashbyhq.com/Acme%20Inc/1": ("ashby", "Acme Inc"), "https://jobs.lever.co/robots.txt": None, "https://boards.greenhouse.io/": None, "https://x.com/acme": None,
                     "https://apply.workable.com/acme/j/1/": ("workable", "acme"), "https://apply.workable.com/j/1": None, "https://acme.recruitee.com/o/x": ("recruitee", "acme"),
                     "https://recruitee.com/blog": None, "https://www.recruitee.com/blog": None}.items():
            self.assertEqual(papan.papan_dari(u), h, u)


class Isi(unittest.TestCase):
    def test_paragraf_dan_poin(self):
        h = "<div><h3>Tugas</h3>\n<ul>\n<li><p>Satu &amp; dua</p></li>\n<li>Tiga<ul><li>Anak</li></ul></li><li> </li></ul><p>Gaji &lt;5 juta<br>Tetap&nbsp;</p><p></p><p>Akhir</p></div>"
        harap = "Tugas\n\n• Satu & dua\n• Tiga\n• Anak\n\nGaji <5 juta\nTetap\n\nAkhir"
        self.assertEqual(r.polos(h), harap)
        self.assertEqual(r.polos(r.html.escape(h)), harap)
        self.assertEqual(r.polos(None), "")

    def test_lever_memuat_judul_bagian(self):
        x = {"text": "T", "categories": {}, "hostedUrl": "u", "descriptionPlain": "Halo\n\n\n\nDunia", "lists": [{"text": "Syarat", "content": "<li>A</li><li>B</li>"}], "additionalPlain": "Tutup"}
        self.assertEqual(r.rapikan("lever", "a", x)["isi"], "Halo\n\nDunia\n\nSyarat\n\n• A\n• B\n\nTutup".replace("Syarat\n\n", "Syarat\n"))

    def test_bentuk_dari_judul(self):
        for judul, harap in {"Senior Full Stack Engineer - Verve for Advertisers (VFA) (contract)": "kontrak", "Smart Contract Engineer": "", "Engineer, Contracts Platform": "", "Software Engineer, Contracts": "",
                             "Backend Engineer - 6 month contract": "kontrak", "UX Designer (Part-Time)": "part-time", "Designer [Freelance]": "kontrak", "Contract Management Engineer": "", "Engineer | Full Time": "full-time",
                             "Engineer (Contract to Hire)": "kontrak", "Internal Tools Engineer": "", "Engineer (Fixed-Term)": "kontrak"}.items():
            self.assertEqual(r.bentuk_judul(judul), harap, judul)
        g = {"title": "Designer (Contract)", "absolute_url": "u"}
        self.assertEqual(r.rapikan("greenhouse", "a", g)["bentuk"], "kontrak")
        self.assertEqual(r.rapikan("ashby", "a", {"title": "Designer (Contract)", "jobUrl": "u", "employmentType": "FullTime"})["bentuk"], "full-time")


class Terpotong(unittest.TestCase):
    """Satu jawaban yang terpotong tidak boleh menghentikan seluruh pengambilan."""

    def test_dilewati_atau_diulang(self):
        putus = http.client.IncompleteRead(b"x", 5)
        with mock.patch("urllib.request.urlopen", side_effect=putus) as buka, mock.patch("time.sleep"):
            self.assertEqual(r.ambil(("ashby", "a")), ("ashby", "a", "IncompleteRead", []))
            with self.assertRaises(http.client.IncompleteRead):
                papan.get("https://x.test")
            self.assertEqual(buka.call_count, 1 + 5)


class Simpan(unittest.TestCase):
    def test_pertama_terlihat_tetap(self):
        db = r.buka_db(":memory:")
        b = {"judul": "a", "lokasi": "", "remote": True, "bentuk": "", "posting": "2026-12-01", "tenggat": "", "link": "u", "isi": ""}
        r.simpan(db, "lever", "a", "ok", [b], "2026-12-01")
        r.simpan(db, "lever", "a", "ok", [{**b, "posting": "2026-12-20"}], "2026-12-20")
        self.assertEqual(db.execute("SELECT posting,pertama,terakhir FROM lowongan").fetchall(), [("2026-12-20", "2026-12-01", "2026-12-20")])


class Atur(unittest.TestCase):
    def test_berkas_asli(self):
        self.assertGreaterEqual(len(r.baca_atur()["pencarian"]), 2)

    def test_menolak_salah_ketik(self):
        asli = r.ATUR.read_text(encoding="utf-8")
        for lama, baru, pesan in [("umur_maksimal_hari", "umur_maksimum", "umur_maksimum"), ('"full-time"]', '"fulltime"]', "fulltime"), ("jumlah_papan = 1400", 'jumlah_papan = "x"', "jumlah_papan"),
                                  ('"remotefirst"]', '"linkedin"]', "linkedin"), ("benih = 1", "benih = ", "tidak bisa dibaca")]:
            self.assertIn(lama, asli)
            with tempfile.TemporaryDirectory() as d:
                f = pathlib.Path(d) / "a.toml"
                f.write_text(asli.replace(lama, baru, 1), encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, pesan):
                    r.baca_atur(f)


if __name__ == "__main__":
    unittest.main()
