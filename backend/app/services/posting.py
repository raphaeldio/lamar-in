"""Lowongan dari iklan yang ditempel pengguna, misalnya dari Instagram, Telegram, atau grup WhatsApp."""
import hashlib
import re

from ..matching import OWN
from ..schemas import Posting
from .ai import EMAIL, NO_COMPANY, UserError
from .boards import INDONESIA, job_skills, location, min_years

MAX_OWN = 10
URL = re.compile(r"https://[^\s<>\"')\]]+")
SALARY = re.compile(r"\bgaji\b|\bsalary\b|\bRp\.?\s*\d", re.I)
FRESH = re.compile(r"fresh\s*-?\s*graduate", re.I)
RECRUITER = re.compile(r"rekrut|recruit|talent|\bHRD?\b", re.I)
FEE = re.compile(r"\b(?:biaya|transfer|deposit|uang jaminan)\b", re.I)
NO_FEE = re.compile(r"\b(?:tidak|tanpa|bebas|gratis|tak|no)\b", re.I)


def posting_id(text: str) -> str:
    """Iklan yang sama selalu mendapat id yang sama, jadi tidak bisa masuk dua kali."""
    return f"{OWN}-{hashlib.sha256(' '.join(text.lower().split()).encode()).hexdigest()[:12]}"


def _clean(items: list[str]) -> list[str]:
    return list(dict.fromkeys(s for i in items if (s := " ".join(i.split())[:60])))[:20]


def _skills(text: str, title: str) -> list[str]:
    """Alamat email dan kalimat "proses rekrutmen" ada di hampir semua iklan, jadi bukan syarat keterampilan."""
    found = job_skills(URL.sub(" ", EMAIL.sub(" ", text)))
    return [s for s in found if s != "Rekrutmen" or RECRUITER.search(title)]


def build_job(text: str, read: Posting) -> dict:
    """Bacaan model diperiksa terhadap teks aslinya sebelum menjadi lowongan."""
    title = " ".join(read.title.split())[:200]
    if len(title) < 2:
        raise UserError("Posisi yang dicari tidak terbaca. Pastikan teksnya iklan lowongan dan menyebut nama posisi.")
    # Alamat tujuan harus benar-benar tertulis di iklan, supaya CV tidak terkirim ke alamat karangan model.
    written = {m.lower(): m for m in EMAIL.findall(text)}
    email = written.get(read.email.strip().lower(), "")[:200]
    url = (m[0].rstrip(".,;")[:1000] if (m := URL.search(text)) else "")
    if not email and not url:
        raise UserError("Iklan ini tidak memuat alamat email atau tautan https untuk melamar. Tambahkan ke teksnya, "
                        "lalu coba lagi.")
    lines = [" ".join(line.split()) for line in text.splitlines() if line.strip()]
    # "Indonesia" sering hanya bagian nama perusahaan, jadi kota didahulukan.
    places = sorted((m[0] for m in INDONESIA.finditer(text)), key=lambda p: p.lower() == "indonesia")
    where = read.city or (places[0] if places else "")
    city, region = location(where) if where else ("", "")
    low, high = (v if v and 0 < v <= 1_000_000_000 else None for v in (read.salary_min, read.salary_max))
    years = read.min_years if read.min_years is not None and 0 <= read.min_years <= 40 else min_years(text)
    return {
        "id": posting_id(text), "title": title, "company": " ".join(read.company.split())[:200] or NO_COMPANY,
        "city": city, "region": region, "work_mode": read.work_mode, "salary_min": low or high, "salary_max": high or low,
        "salary_text": next((line[:80] for line in lines if SALARY.search(line) and not FEE.search(line)), ""),
        "min_years": 0 if years is None and FRESH.search(text) else years,
        "skills": _clean(read.skills) or _skills(text, title), "skills_inferred": True, "credentials": _clean(read.credentials),
        "hours_week": None, "description": "\n".join(lines)[:4000], "email": email, "url": url, "source": OWN,
        "asks_fee": any(FEE.search(line) and not NO_FEE.search(line) for line in lines),
    }
