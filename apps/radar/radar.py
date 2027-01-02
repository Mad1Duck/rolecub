"""Rolecub tahap 1: ambil lowongan dari papan perusahaan, saring tanpa AI, hitung jumlahnya.

python radar.py            lengkapi daftar papan sambil mengambil lowongan, lalu tampilkan hasil
python radar.py --lokal    saring ulang data tersimpan, tanpa internet (setelah mengubah rolecub.toml)
python radar.py --json --hari 2026-12-30    dipakai pekerja: tiap baris keluaran satu JSON (kemajuan, hasil, akhir, selesai)

--json mengirim semua lowongan remote yang masih baru, karena tiap pengguna punya kriterianya sendiri; server yang menyaring.

Semua kriteria ada di rolecub.toml. Hasil: data/rolecub.db, dan data/hasil.csv bila tanpa --json.
Bisa dihentikan kapan saja; pemanggilan berikutnya dengan hari yang sama melanjutkan yang belum.
"""
import argparse
import csv
import datetime as dt
import hashlib
import html
import json
import queue
import re
import sqlite3
import sys
import threading
import tomllib
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bursa
import papan
from bursa import BURSA
from papan import DATA, GALAT, UA

ATUR = Path(__file__).parent / "rolecub.toml"
API = {"greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
       "lever": "https://api.lever.co/v0/postings/{}?mode=json",
       "lever-eu": "https://api.eu.lever.co/v0/postings/{}?mode=json",
       "ashby": "https://api.ashbyhq.com/posting-api/job-board/{}",
       "workable": "https://apply.workable.com/api/v1/widget/accounts/{}?details=true",
       "recruitee": "https://{}.recruitee.com/api/offers/"}
# mulai tanggal ini Recruitee mewajibkan token milik perusahaannya: https://docs.recruitee.com/reference/authentication-1
BERAKHIR = {"recruitee": "2027-02-10"}
BENTUK = {"full-time", "part-time", "kontrak", "magang"}
UMUM = {"sumber": list, "jumlah_papan": int, "benih": int, "abaikan_perusahaan": list}
UMUR_MAKS = 60   # hari; sama dengan batas umur di packages/core/src/kriteria.ts
CARI = {"nama": str, "judul": list, "judul_dikecualikan": list, "bentuk": list, "menerima": list, "umur_maksimal_hari": int}


def baca_atur(path=ATUR):
    """Pengaturan yang sudah diperiksa. Isian salah ketik ditolak."""
    try:
        a = tomllib.loads(Path(path).read_text(encoding="utf-8-sig"))
    except (OSError, tomllib.TOMLDecodeError) as e:
        raise SystemExit(f"{path} tidak bisa dibaca: {e}")

    def cek(isi, bentuk, di):
        if salah := set(isi) ^ set(bentuk):
            raise SystemExit(f"{di}: isian tidak dikenal atau belum ada: {', '.join(sorted(salah))}")
        for k, t in bentuk.items():
            v = isi[k]
            if type(v) is not t or (t is list and not all(isinstance(x, str) and x.strip() for x in v)) or (t is int and v < 1):
                raise SystemExit(f"{di}: isian {k} keliru: {v!r}")
    if salah := set(a) - {"umum", "pencarian"}:
        raise SystemExit(f"Bagian tidak dikenal: {', '.join(sorted(salah))}")
    cek(a.get("umum", {}), UMUM, "[umum]")
    if not a.get("pencarian"):
        raise SystemExit("Belum ada [[pencarian]]")
    for p in a["pencarian"]:
        cek(p, CARI, f"[[pencarian]] {p.get('nama', '?')}")
        if asing := set(p["bentuk"]) - BENTUK:
            raise SystemExit(f"{p['nama']}: bentuk tidak dikenal: {', '.join(asing)}")
        if not p["judul"] or not p["menerima"]:
            raise SystemExit(f"{p['nama']}: judul dan menerima tidak boleh kosong")
    if asing := set(a["umum"]["sumber"]) - set(API) - set(BURSA):
        raise SystemExit(f"Sumber tidak dikenal: {', '.join(asing)}")
    return a


def kata(teks):
    """Huruf kecil tanpa tanda baca, diapit spasi, supaya 'asia' tidak cocok dengan 'Malaysia'."""
    return " " + re.sub(r"[\W_]+", " ", teks or "").strip().lower() + " "


def ada(daftar, teks):
    t = kata(teks)
    return any(kata(d) in t for d in daftar)


def polos(h):
    """HTML menjadi teks dengan paragraf dan poin yang tetap terpisah."""
    h = h or ""
    if "<" not in h:   # Greenhouse mengirim HTML yang di-escape
        h = html.unescape(h)
    t = re.sub(r"<(script|style)\b.*?</\1>", " ", h, flags=re.I | re.S)
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"<li\b[^>]*>\s*(?:<(?:p|div|span)\b[^>]*>\s*)*", "\n• ", t, flags=re.I)
    t = re.sub(r"<br\b[^>]*>", "\n", t, flags=re.I)
    t = re.sub(r"</?(p|div|h[1-6]|ul|ol|table|tr|section|blockquote|hr)\b[^>]*>", "\n\n", t, flags=re.I)
    return rapat(html.unescape(re.sub(r"<[^>]+>", "", t)))


def rapat(t):
    """Buang spasi berlebih; paling banyak satu baris kosong, dan poin-poin berurutan tanpa baris kosong."""
    t = "\n".join(re.sub(r"[^\S\n]+", " ", b).strip() for b in (t or "").splitlines())
    t = re.sub(r"(?m)^•\s*$\n?", "", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    t = re.sub(r"(?m)^(•.*)\n\n(?=•)", r"\1\n", t)
    return t.strip()


KATA_BENTUK = {"kontrak": r"contract(?:or)?|freelance|temporary|temp|fixed[ -]term", "part-time": r"part[ -]?time", "magang": r"intern(?:ship)?", "full-time": r"full[ -]?time|permanent"}


def bentuk_judul(judul):
    """Bentuk kerja dari judul, hanya kalau berdiri sendiri: "Engineer (Contract)" ya, "Smart Contract Engineer" tidak."""
    for bagian in re.split(r"[()\[\],|/:–—]|\s-\s", judul or ""):
        for bentuk, kata_kunci in KATA_BENTUK.items():
            if re.fullmatch(rf"(?:remote )?(?:\d+[ -]?months? )?(?:{kata_kunci})(?: (?:role|position|basis|only|to hire|contract|\d+[ -]?months?|remote))*", bagian.strip(), re.I):
                return bentuk
    return ""


def jenis(teks):
    t = kata(teks)
    for pola, hasil in ((" intern", "magang"), (" part time ", "part-time"), (" parttime ", "part-time"), (" contract", "kontrak"), (" temporary ", "kontrak"),
                        (" freelance ", "kontrak"), (" full time ", "full-time"), (" fulltime ", "full-time"), (" permanent ", "full-time")):
        if pola in t:
            return hasil
    return ""


def rapikan(sistem, papan, x):
    """Satu lowongan dalam bentuk yang sama untuk semua sistem. None kalau tidak ditampilkan perusahaannya."""
    if b := baca(sistem, x):
        b["bentuk"] = b["bentuk"] or bentuk_judul(b["judul"])
    return b


def tempat(lokasi):
    """"Kota, Negara" tiap lokasi, tanpa yang kembar."""
    return "; ".join(dict.fromkeys(filter(None, (", ".join(filter(None, [t.get("city"), t.get("country")])) for t in lokasi or []))))


def daftar_mentah(sistem, d):
    """Lowongan dari satu jawaban. Workable mengirim satu baris per lokasi untuk lowongan yang sama; di sini digabung."""
    if isinstance(d, list):
        return d
    semua = d.get("offers" if sistem == "recruitee" else "jobs") or []
    if sistem != "workable":
        return semua
    unik = {}
    for x in semua:
        lokasi = x.get("locations") or []
        if lama := unik.get(x["url"]):
            lama["locations"] += lokasi
        else:
            unik[x["url"]] = {**x, "locations": [*lokasi]}
    return list(unik.values())


def negara(n):
    """Negara yang boleh melamar. Daftarnya bisa puluhan, dan yang diambil selalu terbuka untuk Indonesia."""
    if not n:
        return "Worldwide"
    return f"Indonesia dan {len(n) - 1} negara lain" if len(n) > 6 and "Indonesia" in n else ", ".join(n)


def baris(teks):
    return " ".join(html.unescape(teks or "").split())


def baca(sistem, x):
    if sistem == "himalayas":
        return dict(perusahaan=x["companyName"], judul=x["title"], lokasi=negara(x.get("locationRestrictions")), remote=True, bentuk=jenis(x.get("employmentType")),
                    posting=dt.datetime.fromtimestamp(x["pubDate"], dt.timezone.utc).date().isoformat(), tenggat="", link=x["applicationLink"], isi=polos(x.get("description")))
    if sistem == "jobicy":
        return dict(perusahaan=baris(x["companyName"]), judul=baris(x["jobTitle"]), lokasi=baris(x.get("jobGeo")), remote=True, bentuk=jenis(" ".join(x.get("jobType") or [])),
                    posting=(x.get("pubDate") or "")[:10], tenggat="", link=x["url"], isi=polos(x.get("jobDescription")))
    if sistem == "remoteok":
        return dict(perusahaan=baris(x["company"]), judul=baris(x["position"]), lokasi=baris(x.get("location")), remote=True, bentuk="",
                    posting=(x.get("date") or "")[:10], tenggat="", link=x["url"], isi=polos(x.get("description")))
    if sistem == "remotejobs":
        w = x.get("location_normalization") or {}
        n = w.get("allowed_countries") or []
        return dict(perusahaan=baris(x["company"]["name"]), judul=baris(x["title"]), lokasi=f"Indonesia dan {len(n) - 1} negara lain" if len(n) > 6 and "ID" in n else baris(x.get("location")),
                    remote=w.get("work_arrangement") not in ("hybrid", "onsite"), bentuk=jenis(x.get("type")),
                    posting=(x.get("posted_at") or "")[:10], tenggat="", link=x["url"], isi=polos(x.get("description")))
    if sistem == "remotefirst":   # lokasi kosong berarti tidak diketahui, bukan seluruh dunia
        return dict(perusahaan=baris(x["company_name"]), judul=baris(x["title"]), lokasi=", ".join(x.get("locations") or []), remote=True, bentuk="",
                    posting=(x.get("published_at") or "")[:10], tenggat="", link=x["url"], isi=polos(x.get("description")))
    if sistem == "greenhouse":
        lok = (x.get("location") or {}).get("name") or ""
        return dict(judul=x["title"], lokasi=lok, remote=ada(["remote", "home based", "anywhere", "worldwide"], lok), bentuk="",
                    posting=(x.get("first_published") or "")[:10], tenggat=(x.get("application_deadline") or "")[:10],
                    link=x["absolute_url"], isi=polos(x.get("content")))
    if sistem == "ashby":
        if x.get("isListed") is False:
            return None
        lok = "; ".join(dict.fromkeys(filter(None, [x.get("location"), *[s.get("location") for s in x.get("secondaryLocations") or []]])))
        # isRemote juga benar untuk hybrid, jadi hanya dipakai kalau workplaceType kosong
        return dict(judul=x["title"], lokasi=lok, remote=(x.get("workplaceType") or ("Remote" if x.get("isRemote") else "")) == "Remote",
                    bentuk={"FullTime": "full-time", "PartTime": "part-time", "Contract": "kontrak", "Temporary": "kontrak", "Intern": "magang"}.get(x.get("employmentType"), ""),
                    posting=(x.get("publishedAt") or "")[:10], tenggat="", link=x["jobUrl"], isi=rapat(x.get("descriptionPlain")))
    if sistem == "workable":
        return dict(judul=x["title"], lokasi=tempat(x.get("locations")), remote=x.get("telecommuting") is True, bentuk=jenis(x.get("employment_type")),
                    posting=(x.get("published_on") or "")[:10], tenggat="", link=x["url"], isi=polos(x.get("description")))
    if sistem == "recruitee":
        return dict(judul=x["title"], lokasi=tempat(x.get("locations")) or x.get("location") or "", remote=x.get("remote") is True, bentuk=jenis(x.get("employment_type_code")),
                    posting=(x.get("published_at") or "")[:10], tenggat=(x.get("close_at") or "")[:10], link=x["careers_url"],
                    isi=rapat(polos(x.get("description")) + "\n\n" + polos(x.get("requirements"))))
    c = x.get("categories") or {}
    t = x.get("createdAt")
    return dict(judul=x["text"], lokasi="; ".join(c.get("allLocations") or [c.get("location") or ""]), remote=x.get("workplaceType") == "remote",
                bentuk=jenis(c.get("commitment")), posting=dt.datetime.fromtimestamp(t / 1000, dt.timezone.utc).date().isoformat() if t else "", tenggat="",
                link=x["hostedUrl"], isi=rapat("\n\n".join([x.get("descriptionPlain") or "", *[f"{s.get('text') or ''}\n{polos(s.get('content'))}" for s in x.get("lists") or []], x.get("additionalPlain") or ""])))


def lokasi_status(lokasi, menerima):
    """cocok = wilayahnya disebut; cek = hanya 'Remote'; gugur = wilayah lain."""
    if ada(menerima, lokasi):
        return "cocok"
    sisa = set(kata(lokasi).split()) - {"remote", "fully", "100", "home", "based", "work", "from", "location", "locations", "flexible", "first", "or", "hybrid"}
    return "gugur" if sisa else "cek"


def saring(baris, p, hari_ini):
    """(tahap terakhir yang dilewati 0-5, status). Status hanya untuk yang lolos semua."""
    if not ada(p["judul"], baris["judul"]) or ada(p["judul_dikecualikan"], baris["judul"]):
        return 0, None
    if not baris["posting"] or (hari_ini - dt.date.fromisoformat(baris["posting"])).days > p["umur_maksimal_hari"]:
        return 1, None
    if not baris["remote"]:
        return 2, None
    if baris["bentuk"] and baris["bentuk"] not in p["bentuk"]:
        return 3, None
    s = lokasi_status(baris["lokasi"], p["menerima"])
    return (4, None) if s == "gugur" else (5, s)


def ambil(tugas):
    sistem, papan = tugas
    try:
        with urllib.request.urlopen(urllib.request.Request(API[sistem].format(urllib.parse.quote(papan)), headers=UA), timeout=45) as r:
            d = json.load(r)
        return sistem, papan, "ok", [b for x in daftar_mentah(sistem, d) if (b := rapikan(sistem, papan, x))]
    except urllib.error.HTTPError as e:
        return sistem, papan, str(e.code), []
    except (*GALAT, TypeError, AttributeError) as e:
        return sistem, papan, type(e).__name__, []


def buka_db(path):
    db = sqlite3.connect(path)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS papan(sistem TEXT, papan TEXT, hari TEXT, status TEXT, jumlah INT, PRIMARY KEY(sistem, papan));
        CREATE TABLE IF NOT EXISTS lowongan(link TEXT PRIMARY KEY, sistem TEXT, papan TEXT, judul TEXT, lokasi TEXT, remote INT, bentuk TEXT,
            posting TEXT, tenggat TEXT, isi TEXT, pertama TEXT, terakhir TEXT);
        CREATE INDEX IF NOT EXISTS lowongan_papan ON lowongan(sistem, papan);""")
    return db


def simpan(db, sistem, papan, status, lowongan, hari):
    db.execute("INSERT OR REPLACE INTO papan VALUES(?,?,?,?,?)", (sistem, papan, hari, status, len(lowongan)))
    for b in lowongan:
        b = b if b["remote"] else {**b, "isi": ""}   # isi hanya untuk calon yang akan dibaca AI, supaya berkasnya kecil
        db.execute("""INSERT INTO lowongan VALUES(:link,:s,:p,:judul,:lokasi,:remote,:bentuk,:posting,:tenggat,:isi,:h,:h)
            ON CONFLICT(link) DO UPDATE SET judul=:judul,lokasi=:lokasi,remote=:remote,bentuk=:bentuk,posting=:posting,tenggat=:tenggat,isi=:isi,terakhir=:h""",
                   {**b, "s": sistem, "p": b.get("perusahaan", papan), "h": hari})


def prioritas(benih, papan):
    """Angka 0-1 yang tetap untuk papan ini. Sampel = papan dengan angka terkecil, jadi acak merata dan
    tidak bergantung pada urutan datangnya halaman indeks."""
    s, p = papan
    return int(hashlib.sha256(f"{benih}/{s}/{p.lower()}".encode()).hexdigest()[:13], 16) / 16**13


def dikenal(u, hari=""):
    abai = {x.lower() for x in u["abaikan_perusahaan"]}
    return sorted((t for t in papan.daftar() if t[0] in u["sumber"] and hari < BERAKHIR.get(t[0], "9999") and t[1].lower() not in abai), key=lambda t: prioritas(u["benih"], t))


def baris_hasil(atur, lowongan, hari):
    """Yang lolos saringan, satu baris per pencarian."""
    hasil = []
    for p in atur["pencarian"]:
        for b in lowongan:
            n, s = saring(b, p, dt.date.fromisoformat(hari))
            if n == 5 and b["link"].startswith(("https://", "http://")):
                hasil.append({"pencarian": p["nama"], "status": s, "perusahaan": b["papan"], **{k: b[k] for k in ("sistem", "judul", "lokasi", "bentuk", "posting", "tenggat", "pertama", "terakhir", "link", "isi")}})
    return hasil


def baris_remote(atur, lowongan, hari):
    """Semua yang remote dan masih baru, tanpa melihat kriteria."""
    batas = (dt.date.fromisoformat(hari) - dt.timedelta(days=UMUR_MAKS)).isoformat()
    return [{"perusahaan": b["papan"], **{k: b[k] for k in ("sistem", "judul", "lokasi", "bentuk", "posting", "tenggat", "pertama", "terakhir", "link", "isi")}}
            for b in lowongan if b["remote"] and b["posting"] >= batas and b["link"].startswith(("https://", "http://"))]


class Pengambil:
    def __init__(self, db, atur, hari, lapor, pilih=baris_hasil, tambahan=()):
        """`lapor` menerima satu dict: {"kemajuan": teks, "rincian": {...}} atau {"hasil": [baris]}. `tambahan` = papan yang selalu diambil, di luar sampel."""
        self.db, self.atur, self.u, self.hari, self.lapor = db, atur, atur["umum"], hari, lapor
        self.pilih = pilih
        self.tambahan = [(s, p) for s, p in tambahan if s in API and hari < BERAKHIR.get(s, "9999")]
        db.row_factory = sqlite3.Row
        self.sudah = {(r["sistem"], r["papan"]): r["jumlah"] for r in db.execute("SELECT * FROM papan WHERE hari=? AND status IN ('ok','404')", (hari,))}
        self.beruntun_gagal = 0
        self.dicoba = set()   # yang gagal dicoba sekali lagi di tahap akhir, bukan terus-menerus
        self.bursa_kini = None   # (sistem, jumlah) situs yang sedang dibaca
        self.terbaru = []

    def kemajuan(self, teks):
        self.lapor({"kemajuan": teks, "rincian": self.rincian()})

    def rincian(self):
        """Keadaan tiap sumber, untuk ditampilkan. Bentuknya RincianRadar di packages/core."""
        papan_hari = {r["sistem"]: r for r in self.db.execute("SELECT sistem, max(status) status, sum(jumlah > 0) isi, sum(jumlah) lowongan FROM papan WHERE hari=? GROUP BY sistem", (self.hari,))}
        sumber = []
        for s in BURSA:
            if s in self.u["sumber"]:
                r, kini = papan_hari.get(s), self.bursa_kini if self.bursa_kini and self.bursa_kini[0] == s else None
                sumber.append({"sistem": s, "keadaan": "jalan" if kini else "menunggu" if not r else "selesai" if r["status"] == "ok" else "gagal", "lowongan": kini[1] if kini else r["lowongan"] if r else 0})
        isi = 0
        for s in API:
            r = papan_hari.get(s)
            if r or (s in self.u["sumber"] and self.hari < BERAKHIR.get(s, "9999")):
                isi += r["isi"] if r else 0
                sumber.append({"sistem": s, "keadaan": "menunggu" if not r else "jalan", "lowongan": r["lowongan"] if r else 0, "perusahaan": r["isi"] if r else 0})
        total = self.u["jumlah_papan"]
        return {"sumber": sumber, "perusahaan": {"selesai": min(isi, total), "total": total}, "terbaru": self.terbaru}

    def blok(self, tugas):
        """Ambil sampai 60 papan, simpan, lalu laporkan yang lolos saringan."""
        with ThreadPoolExecutor(6) as x:
            jawaban = list(x.map(ambil, tugas))
        self.dicoba.update(tugas)
        for s, p, status, lowongan in jawaban:
            simpan(self.db, s, p, status, lowongan, self.hari)
            if status in ("ok", "404"):
                self.sudah[s, p] = len(lowongan)
        self.db.commit()
        self.terbaru = [{"sistem": s, "papan": p, "lowongan": len(lowongan)} for s, p, _, lowongan in jawaban if lowongan][-6:] or self.terbaru
        berhasil = any(status in ("ok", "404") for _, _, status, _ in jawaban)
        self.beruntun_gagal = 0 if berhasil else self.beruntun_gagal + 1
        if self.beruntun_gagal == 3:
            raise SystemExit("Perusahaan tidak bisa dihubungi. Periksa internet.")
        baru = [dict(r) for s, p, status, _ in jawaban if status == "ok" for r in self.db.execute("SELECT * FROM lowongan WHERE sistem=? AND papan=? AND terakhir=?", (s, p, self.hari))]
        if hasil := self.pilih(self.atur, baru, self.hari):
            self.lapor({"hasil": hasil})

    def ambil_tambahan(self):
        tugas = [t for t in self.tambahan if t not in self.sudah]
        for i in range(0, len(tugas), 60):
            self.blok(tugas[i:i + 60])

    def ambil_bursa(self):
        """Situs lowongan, disimpan tiap halaman. Yang gagal tidak menghentikan pengambilan dari perusahaan."""
        for s in BURSA:
            if s not in self.u["sumber"] or (s, s) in self.sudah:
                continue
            jumlah, status = 0, "ok"
            self.bursa_kini = (s, 0)
            self.kemajuan(f"Mengambil lowongan dari {BURSA[s]}")
            try:
                for mentah in bursa.halaman(s):
                    lowongan = [rapikan(s, s, x) for x in mentah]
                    simpan(self.db, s, s, "sebagian", lowongan, self.hari)
                    self.db.commit()
                    jumlah += len(lowongan)
                    self.bursa_kini = (s, jumlah)
                    self.kemajuan(f"Mengambil lowongan dari {BURSA[s]}")
                    link = list({b["link"] for b in lowongan})
                    baru = [dict(r) for r in self.db.execute(f"SELECT * FROM lowongan WHERE link IN ({','.join('?' * len(link))})", link)]
                    if hasil := self.pilih(self.atur, baru, self.hari):
                        self.lapor({"hasil": hasil})
                self.sudah[s, s] = jumlah
            except urllib.error.HTTPError as e:
                status = f"HTTP {e.code}"
            except (*GALAT, TypeError, AttributeError) as e:
                status = type(e).__name__
            self.bursa_kini = None
            if status != "ok":
                print(f"{s}: {status} sesudah {jumlah} lowongan", file=sys.stderr)
            self.db.execute("INSERT OR REPLACE INTO papan VALUES(?,?,?,?,?)", (s, s, self.hari, status, jumlah))
            self.db.commit()

    def cicil(self, selesai, total):
        """Selagi daftar belum lengkap: ambil bagian dari papan yang sudah dikenal yang nantinya juga masuk sampel."""
        semua = dikenal(self.u, self.hari)
        # indeks bulan lalu sudah lengkap; tanpa itu, jumlah akhirnya diperkirakan dari halaman yang sudah ada
        satu_indeks = len(list(DATA.glob("cc_*"))) == 1
        perkiraan = len(semua) * total / max(selesai, 1) if satu_indeks else len(semua)
        batas = self.u["jumlah_papan"] / max(perkiraan, 1)
        tugas = [t for t in semua if t not in self.sudah and t not in self.dicoba and prioritas(self.u["benih"], t) < batas]
        self.mendata(selesai, total)
        for i in range(0, len(tugas), 60):
            self.blok(tugas[i:i + 60])
            self.mendata(selesai, total)

    def mendata(self, selesai, total):
        self.kemajuan(f"Mendata perusahaan: {selesai} dari {total} halaman · {len(self.sudah)} perusahaan sudah diperiksa")

    def jalan(self):
        gagal, halaman = [], queue.Queue()

        def unduh_indeks():
            try:
                for x in papan.lengkapi(gagal):
                    halaman.put(x)
            except Exception as e:
                gagal.append(f"indeks: {e}")
            finally:
                halaman.put(None)

        self.kemajuan("Menyiapkan daftar perusahaan")
        self.ambil_tambahan()
        self.ambil_bursa()
        threading.Thread(target=unduh_indeks, daemon=True).start()
        # server indeks lambat, jadi selagi menunggunya sebagian kuota diisi dari papan yang sudah dikenal.
        # Hanya sepertiga, supaya situs yang belum terdata tetap kebagian.
        while True:
            cadangan = [t for t in dikenal(self.u, self.hari)[:self.u["jumlah_papan"] // 3] if t not in self.sudah and t not in self.dicoba][:60]
            try:
                x = halaman.get(block=not cadangan)
            except queue.Empty:
                self.blok(cadangan)
                self.kemajuan(f"Mendata perusahaan · {len(self.sudah)} perusahaan sudah diperiksa")
                continue
            if x is None:
                break
            self.cicil(*x)
        semua, target = dikenal(self.u, self.hari), self.u["jumlah_papan"]
        if not semua:
            raise SystemExit("Daftar perusahaan belum bisa diambil: " + "; ".join(gagal)[:200])
        i = isi = 0
        while i < len(semua) and isi < target:
            blok = semua[i:i + 60]
            if tugas := [t for t in blok if t not in self.sudah]:
                self.blok(tugas)
            isi += sum(self.sudah.get(t, 0) > 0 for t in blok)
            i += 60
            self.kemajuan(f"Mengambil lowongan: {min(isi, target)} dari {target} perusahaan")
        # yang tadi gagal dicoba sekali lagi
        self.ambil_tambahan()
        self.ambil_bursa()
        n = Counter(r["status"] for r in self.db.execute("SELECT status FROM papan WHERE hari=?", (self.hari,)))
        rusak = sum(n.values()) - n["ok"] - n["404"]
        if n["ok"] <= rusak:
            raise SystemExit(f"Kebanyakan perusahaan tidak bisa dihubungi ({rusak} gagal, {n['ok']} berhasil). Hasil lama dipertahankan.")
        self.kemajuan("Menyimpan hasil")
        return gagal


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lokal", action="store_true")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--hari", type=dt.date.fromisoformat, default=dt.date.today())
    ap.add_argument("--tambahan", type=json.loads, default=[], help='papan yang selalu diambil: [["lever","acme"]]')
    ap.add_argument("--atur", type=Path, default=ATUR)
    a = ap.parse_args()
    atur, hari = baca_atur(a.atur), a.hari.isoformat()
    DATA.mkdir(exist_ok=True)
    db = buka_db(DATA / "rolecub.db")

    def lapor(x):
        if a.json:
            print(json.dumps(x), flush=True)
        elif "kemajuan" in x:
            print(x["kemajuan"], flush=True)

    db.row_factory = sqlite3.Row
    if not a.lokal:
        for g in Pengambil(db, atur, hari, lapor, baris_remote if a.json else baris_hasil, a.tambahan).jalan():
            print("Halaman indeks belum lengkap:", g, file=sys.stderr)
    else:
        hari = db.execute("SELECT max(hari) FROM papan").fetchone()[0]
        if not hari:
            raise SystemExit("Belum ada data. Jalankan tanpa --lokal dulu.")
    # hanya papan dan lowongan yang terlihat pada pengambilan ini
    semua = [dict(r) for r in db.execute("SELECT * FROM lowongan WHERE terakhir=?", (hari,))]
    if a.json:
        # dikirim sekali lagi seluruhnya: yang belum sempat disimpan sebelum terputus ikut masuk
        for i in range(0, len(hasil := baris_remote(atur, semua, hari)), 200):
            lapor({"akhir": hasil[i:i + 200]})
        lapor({"selesai": {"hari": hari}})
        return
    hasil = baris_hasil(atur, semua, hari)
    status = Counter(r["status"] for r in db.execute("SELECT status FROM papan WHERE hari=?", (hari,)))
    isi = db.execute("SELECT count(*) FROM papan WHERE hari=? AND jumlah>0", (hari,)).fetchone()[0]
    print(f"Diambil {hari}: {isi} papan berisi {len(semua)} lowongan. Status papan: {dict(status)}")
    for p in atur["pencarian"]:
        tahap = [saring(b, p, dt.date.fromisoformat(hari))[0] for b in semua]
        print(f"\n[{p['nama']}]")
        for i, nama in enumerate(["judul cocok", f"maksimal {p['umur_maksimal_hari']} hari", "remote", "bentuk kerja tidak bertentangan", "lokasi tidak bertentangan"], 1):
            print(f"  {nama:34}{sum(n >= i for n in tahap):>7}")
        milik = [h for h in hasil if h["pencarian"] == p["nama"]]
        c = sorted((h for h in milik if h["status"] == "cocok"), key=lambda h: (h["perusahaan"].lower(), h["judul"]))
        print(f"  Calon dengan wilayah disebut: {len(c)} lowongan dari {len({h['perusahaan'].lower() for h in c})} perusahaan; perlu dicek: {len(milik) - len(c)}")
        for h in c:
            print(f"   - {h['perusahaan']} | {h['judul']} | {h['lokasi'][:80]} | {h['posting']} | {h['link']}")
    with (DATA / "hasil.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, ["pencarian", "status", "perusahaan", "judul", "lokasi", "bentuk", "posting", "tenggat", "pertama", "link"], extrasaction="ignore")
        w.writeheader()
        w.writerows(hasil)
    print("\nAsal negara perusahaan belum disaring, karena tidak ada di data. Daftar lengkap: data/hasil.csv")


if __name__ == "__main__":
    main()
