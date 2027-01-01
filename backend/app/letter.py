"""Format baku surat lamaran. Kerangka dan data disusun di sini; model hanya menulis kalimatnya.

Dengan begitu bagian wajib selalu ada, apa pun modelnya, dan data pribadi tidak perlu dikirim ke model.
"""
import re
from datetime import date

from .schemas import Draft, LetterParts, Profile

NO_COMPANY = "Perusahaan tidak disebutkan"
MONTHS = ("Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember").split()
# Urutan dan nama baris biodata. Baris yang datanya kosong tidak ditulis.
BIODATA = {
    "name": "Nama", "birth": "Tempat, tanggal lahir", "gender": "Jenis kelamin", "education": "Pendidikan terakhir",
    "address": "Alamat", "phone": "No. HP", "email": "Email", "marital_status": "Status perkawinan",
}
PRIVATE = {"birth", "gender", "address", "phone", "email", "marital_status"}
SOURCES = {"Jooble": "Jooble", "contoh": "papan lowongan", "tempel": "iklan perusahaan"}
SPECIAL = ((r"ijazah", "Ijazah"), (r"transkrip", "Transkrip nilai"), (r"pas.?foto|foto", "Pas foto"))
KINDS = {"cv": "Curriculum Vitae", "certificate": "Sertifikat", "portfolio": "Portofolio"}


def enclosures(documents: list[dict]) -> list[str]:
    """Hanya berkas yang benar-benar terlampir."""
    names = []
    for kind, label in KINDS.items():
        files = [d["filename"] for d in documents if d["kind"] == kind]
        special = [next((text for pattern, text in SPECIAL if re.search(pattern, f, re.I)), "") for f in files]
        plain = special.count("")
        names += [f"{label} ({plain} berkas)" if plain > 1 else label] if plain else []
        names += [s for s in special if s]
    return list(dict.fromkeys(names))


def numbered(items: list[str]) -> str:
    return "\n".join(f"{i}. {item}" for i, item in enumerate(items, 1))


def compose(profile: Profile, job: dict, parts: LetterParts, documents: list[dict], tone: str = "",
            today: date | None = None) -> Draft:
    today = today or date.today()
    known = job["company"] != NO_COMPANY
    warm = tone == "warm"
    name = profile.name or "Pelamar"
    place = f"{profile.city}, " if profile.city else ""
    source = SOURCES.get(job.get("source", ""), "situs karier perusahaan")
    opening = (f"Sesuai dengan informasi yang saya peroleh dari {source} mengenai lowongan kerja"
               f"{' di ' + job['company'] if known else ''}, bersama ini saya mengajukan lamaran untuk posisi "
               f"{job['title']}. {parts.motivation.strip()}")
    rows = [f"{label}: {value}" for key, label in BIODATA.items() if (value := getattr(profile, key).strip())]
    jobs = [e.title + (f", {e.company}" if e.company else "") + (f" ({e.period})" if e.period else "")
            for e in profile.experiences[:5]]
    attached = enclosures(documents)
    blocks = [
        f"{place}{today.day} {MONTHS[today.month - 1]} {today.year}",
        f"Kepada Yth.\nHRD {job['company']}" if known else "Kepada Yth.\nBapak/Ibu HRD",
        "Halo Bapak/Ibu," if warm else "Dengan hormat,",
        opening.strip(),
        "Berikut biodata singkat saya:\n" + "\n".join(rows) if rows else "",
        "Saya memiliki pengalaman bekerja sebagai:\n" + numbered(jobs) if jobs else "",
        parts.strengths.strip(),
        "Sebagai bahan pertimbangan, berikut saya lampirkan:\n" + numbered(attached) if attached else "",
        parts.closing.strip(),
        "Demikian surat lamaran kerja ini saya sampaikan. Atas perhatian Bapak/Ibu, saya ucapkan terima kasih.",
        f"{'Salam hangat' if warm else 'Hormat saya'},\n\n{name}",
    ]
    return Draft(subject=f"Lamaran {job['title']} - {name}", body="\n\n".join(b for b in blocks if b))


def style_sample(body: str) -> str:
    """Contoh gaya dari surat yang disunting, tanpa biodata, karena contoh ini dikirim ke model."""
    labels = "|".join(re.escape(x) for x in BIODATA.values())
    kept = [line for line in body.splitlines() if not re.match(rf"\s*(?:{labels})\s*:", line, re.I)]
    text = re.sub(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:\+62|\b62|\b0)8[\d\s-]{7,13}\d", "", "\n".join(kept))
    return text[:1500]
