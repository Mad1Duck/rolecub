"""Daftar papan lowongan dari indeks publik Common Crawl. Dipakai oleh radar.py.

Common Crawl hanya mencatat halaman yang pernah dikunjunginya, jadi daftarnya luas tetapi tidak lengkap.
"""
import http.client
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).parent / "data"
UA = {"User-Agent": "rolecub/1.0"}
SITUS = {"boards.greenhouse.io": "greenhouse", "job-boards.greenhouse.io": "greenhouse",
         "jobs.lever.co": "lever", "jobs.eu.lever.co": "lever-eu", "jobs.ashbyhq.com": "ashby",
         "apply.workable.com": "workable", "recruitee.com": "recruitee"}
# tiap perusahaan punya subdomain sendiri
SUBDOMAIN = {"recruitee.com"}
BUKAN_SUBDOMAIN = {"www", "app", "api", "docs", "support", "help", "blog"}
BUKAN = {"embed", "robots.txt", "favicon.ico", "api", "static", "assets", "_next", "sitemap.xml", "users", "v1", ""}

# HTTPException = jawaban terpotong di tengah jalan, dan itu bukan OSError
GALAT = (OSError, ValueError, KeyError, http.client.HTTPException)


def get(url, coba=5):
    for i in range(coba):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code == 404 or i == coba - 1:
                raise
        except (OSError, http.client.HTTPException):
            if i == coba - 1:
                raise
        time.sleep(3 * 2**i)


def papan_dari(url):
    """(sistem, papan) dari satu alamat, atau None kalau bukan halaman perusahaan."""
    u = urllib.parse.urlsplit(url)
    sub, _, induk = (u.hostname or "").partition(".")
    if induk in SUBDOMAIN:
        return None if sub in BUKAN_SUBDOMAIN or not re.fullmatch(r"[a-z0-9-]{2,63}", sub) else (SITUS[induk], sub)
    sistem = None if u.hostname in SUBDOMAIN else SITUS.get(u.hostname or "")
    if not sistem:
        return None
    nama = urllib.parse.unquote(u.path.split("/")[1] if u.path.count("/") else "").strip()
    if nama == "embed":
        nama = urllib.parse.parse_qs(u.query).get("for", [""])[0].strip()
    if nama.lower() in BUKAN or not re.fullmatch(r"[\w .&+'-]{2,80}", nama):
        return None
    return sistem, nama


def tulis(f, isi):
    """Utuh atau tidak sama sekali, supaya proses yang mati di tengah jalan tidak meninggalkan halaman terpotong."""
    sementara = f.with_suffix(".tmp")
    sementara.write_text(isi, encoding="utf-8")
    sementara.replace(f)


def daftar():
    """Semua (sistem, papan) dari halaman yang sudah terunduh, termasuk indeks bulan sebelumnya."""
    unik = {}
    for f in sorted(DATA.glob("cc_*/*.txt")):
        for b in f.read_text(encoding="utf-8").splitlines():
            s, p = b.split("\t")
            unik.setdefault((s, p.lower()), p)
    return sorted((s, p) for (s, _), p in unik.items())


def lengkapi(gagal):
    """Unduh halaman indeks yang belum ada. Menghasilkan (halaman selesai, total) di awal dan tiap satu halaman masuk.

    Yang gagal dicatat di `gagal` dan dicoba lagi pada pemanggilan berikutnya.
    """
    DATA.mkdir(exist_ok=True)
    indeks = json.loads(get("https://index.commoncrawl.org/collinfo.json"))[0]["id"]
    folder = DATA / f"cc_{indeks}"
    folder.mkdir(exist_ok=True)

    def alamat(host):
        return f"https://index.commoncrawl.org/{indeks}-index?url={f'*.{host}' if host in SUBDOMAIN else f'{host}/*'}&output=json&fl=url"
    catatan = folder / "halaman.json"
    jumlah = json.loads(catatan.read_text(encoding="utf-8")) if catatan.exists() else {}
    for host in SITUS:
        if host not in jumlah:
            try:
                jumlah[host] = json.loads(get(alamat(host) + "&showNumPages=true"))["pages"]
                tulis(catatan, json.dumps(jumlah))
            except GALAT as e:
                gagal.append(f"{host}: {e}")
    # bergantian antar situs, supaya tiap sistem cepat terwakili
    semua = sorted(((h, i) for h, n in jumlah.items() for i in range(n)), key=lambda x: x[1])
    kurang = [(h, i) for h, i in semua if not (folder / f"{h}_{i}.txt").exists()]
    selesai = len(semua) - len(kurang)
    yield selesai, len(semua)
    for host, i in kurang:
        try:
            isi = {papan_dari(json.loads(b)["url"]) for b in get(f"{alamat(host)}&page={i}").splitlines()}
        except urllib.error.HTTPError as e:
            if e.code != 404:   # 404 = halaman ini tidak memuat alamat yang cocok
                gagal.append(f"{host} halaman {i}: {e}")
                continue
            isi = set()
        except GALAT as e:
            gagal.append(f"{host} halaman {i}: {e}")
            continue
        tulis(folder / f"{host}_{i}.txt", "\n".join(sorted("\t".join(x) for x in isi if x)))
        selesai += 1
        yield selesai, len(semua)
        time.sleep(1)
