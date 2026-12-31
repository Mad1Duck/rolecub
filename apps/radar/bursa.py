"""Situs lowongan remote dengan API resmi, dibaca tanpa kunci. Salinan TypeScript-nya di apps/desktop/src/radar/bursa.ts.

Syaratnya: sumbernya disebut dengan tautan, dan tombol lamar memakai link dari API apa adanya.
  himalayas: https://himalayas.app/api, https://himalayas.app/terms#api
  jobicy:    https://jobicy.com/jobs-rss-feed
  remoteok:  https://remoteok.com/api (bagian "legal")
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

from papan import GALAT, UA

BURSA = {"himalayas": "Himalayas", "jobicy": "Jobicy", "remoteok": "Remote OK"}
MAKS = 250   # halaman; pengaman kalau situsnya tidak pernah berkata habis


def ambil_json(url, coba=4):
    """Isi JSON. 429 dan gangguan sesaat diulang sesudah menunggu."""
    for i in range(coba):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45) as r:
                return json.load(r)
        except GALAT as e:
            if i == coba - 1 or (isinstance(e, urllib.error.HTTPError) and e.code != 429 and e.code < 500):
                raise
            tunggu = e.headers.get("Retry-After", "") if isinstance(e, urllib.error.HTTPError) else ""
            time.sleep(min(int(tunggu), 120) if tunggu.isdigit() else 5 * 2 ** i)


def halaman(sistem, ambil=ambil_json):
    """Lowongan mentah, sehalaman demi sehalaman."""
    if sistem == "remoteok":
        yield [x for x in ambil("https://remoteok.com/api") if x.get("position")]   # yang pertama berisi syarat pemakaian
        return
    kursor = ""
    for i in range(1, MAKS + 1):
        if sistem == "himalayas":   # seluruh isinya lebih dari 100 ribu, jadi hanya yang terbuka untuk pelamar di Indonesia
            daftar = ambil(f"https://himalayas.app/jobs/api/search?country=ID&sort=recent&page={i}")["jobs"]
            if not daftar:
                return
            yield daftar
        else:
            d = ambil("https://jobicy.com/api/jobs?count=100" + (f"&cursor={urllib.parse.quote(kursor)}" if kursor else ""))
            yield d["jobs"]
            if not (kursor := d.get("nextCursor")):
                return
        time.sleep(0.3)
