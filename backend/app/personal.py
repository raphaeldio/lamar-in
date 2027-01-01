"""Profil Karier Pribadi: bobot prioritas, nilai "Cocok untuk Anda", dan pelajaran dari perilaku.

Semua hitungan di sini kode biasa. Skor kecocokan CV dan batas 90% tidak pernah diubah; yang berubah hanya urutannya.
"""
import re
import time

from .db import Database
from .letter import style_sample
from .schemas import Effects, PreferenceAnswers
from .services.jobs import CITIES

DIMENSIONS = {
    "pay": "Gaji", "place": "Lokasi dan cara kerja", "growth": "Perkembangan karier",
    "balance": "Keseimbangan hidup", "field": "Bidang perusahaan",
}
MODES = {"onsite": "di kantor", "hybrid": "hybrid", "remote": "remote"}
INDUSTRIES = {
    "Teknologi": ["Kata.ai", "Devoteam", "Braze", "Datadog", "Elastic", "Grab", "NielsenIQ", "SEEK", "Tani Makmur Tech"],
    "Keuangan": ["Amar Bank", "Nium", "Xendit", "Binance", "OKX", "Airwallex", "Arunika Bank", "Sagara Pay"],
    "Perhotelan dan wisata": ["Accor", "Agoda", "Meridian Travel"],
    "Ritel dan e-commerce": ["Carousell Group", "Nusantara Retail", "Rimba Commerce", "Kopi Senja Digital"],
    "Logistik": ["Logisly", "Expeditors", "Lalamove", "Ninja Van", "Laut Biru Logistik"],
    "Industri dan manufaktur": ["Bosch"],
    "Media dan kreatif": ["Ogilvy"],
    "Pendidikan": ["Cakrawala Edu"],
    "Kesehatan": ["Sehat Bersama"],
}
COMPANY_INDUSTRY = {company: name for name, companies in INDUSTRIES.items() for company in companies}

STEP = 0.15       # pergeseran terbesar dari satu perilaku
MAX_SHIFT = 0.6   # total pergeseran perilaku per prioritas; jawaban langsung selalu lebih besar dari ini
MIN_COVERAGE = 0.4  # bagian bobot yang datanya harus tersedia sebelum angka ditampilkan
KEEP = 50
NEAR_SHOWN = 8    # sama dengan jumlah "Hampir cocok" di layar hasil

SENIOR = re.compile(r"\b(?:senior|lead|head|manager|manajer|principal|supervisor)\b", re.I)
LEARNING = re.compile(r"mentor|pelatihan|training|career development|pengembangan karier|learning budget|beasiswa", re.I)
HEAVY = re.compile(r"lembur|overtime|akhir pekan|weekends?\b|\bshifts?\b|on-call", re.I)


# ---- Penyimpanan ----
def load(db: Database, user_id: str) -> dict:
    row = db.one("SELECT data FROM preferences WHERE user_id=?", user_id)
    data = row["data"] if row else {"enabled": True, "answers": None}
    # Data dari sebelum ada sesi perkenalan: yang sudah menjawab tidak ditanya lagi.
    data.setdefault("onboarded", bool(data["answers"]))
    signals = db.all("SELECT id, data, note, created FROM signals WHERE user_id=? ORDER BY created DESC LIMIT ?",
                     user_id, KEEP)
    return {**data, "signals": signals}


def save(db: Database, user_id: str, **changes) -> None:
    """Mengubah enabled, answers, atau onboarded. Yang tidak disebut tetap seperti semula."""
    now = load(db, user_id)
    data = {k: changes.get(k, now[k]) for k in ("enabled", "answers", "onboarded")}
    db.execute("DELETE FROM preferences WHERE user_id=?", user_id)
    db.insert("preferences", user_id=user_id, data=data)


def remember(db: Database, user_id: str, key: str, note: str, **data) -> None:
    """Satu pelajaran per kejadian. Kunci yang sama menimpa, jadi pengulangan tidak dihitung dua kali."""
    if not load(db, user_id)["enabled"]:
        return
    db.execute("DELETE FROM signals WHERE id=? AND user_id=?", key, user_id)
    db.insert("signals", id=key, user_id=user_id, data=data, note=note, created=time.time())


# ---- Bobot ----
def weights(prefs: dict) -> dict[str, dict]:
    """Bobot tiap prioritas dan asalnya. Jawaban memberi dasar, perilaku menggeser dalam batas."""
    base = dict.fromkeys(DIMENSIONS, 1.0)
    answers = PreferenceAnswers(**prefs["answers"]) if prefs["answers"] else None
    explicit = set()
    if answers:
        if answers.top:
            base[answers.top] += 2
            explicit.add(answers.top)
        if answers.trade:
            base[answers.trade] += 1
            explicit.add(answers.trade)
        if answers.industries:
            base["field"] += 0.5
            explicit.add("field")
        if answers.work_mode:
            base["place"] += 0.5
            explicit.add("place")
    result = {}
    for key, value in base.items():
        shift = sum(s["data"].get("dims", {}).get(key, 0) for s in prefs["signals"])
        shift = max(-MAX_SHIFT, min(MAX_SHIFT, shift))
        # Yang disebut langsung oleh pengguna tidak pernah turun karena perilaku.
        if key in explicit:
            shift = max(0.0, shift)
        result[key] = {"value": max(0.2, value + shift), "answered": key in explicit, "shift": round(shift, 2)}
    total = sum(w["value"] for w in result.values())
    for w in result.values():
        w["share"] = w["value"] / total
    return result


def active(prefs: dict) -> bool:
    answers = prefs["answers"] and any(PreferenceAnswers(**prefs["answers"]).model_dump(exclude={"tone"}).values())
    return prefs["enabled"] and bool(answers or any(s["data"].get("dims") for s in prefs["signals"]))


def tone(prefs: dict) -> tuple[str, str]:
    """(gaya surat, asalnya). Jawaban menang atas kebiasaan menyunting."""
    if not prefs["enabled"]:
        return "", ""
    if prefs["answers"] and prefs["answers"].get("tone"):
        return prefs["answers"]["tone"], "answer"
    lengths = [s["data"]["length"] for s in prefs["signals"] if s["data"].get("length")]
    return ("brief", "behavior") if lengths.count("shorter") > lengths.count("longer") else ("", "")


def letter_style(prefs: dict) -> dict:
    samples = [s["data"]["sample"] for s in prefs["signals"] if s["data"].get("sample")] if prefs["enabled"] else []
    return {"tone": tone(prefs)[0], "samples": samples[:2]}


# ---- Nilai lowongan ----
def _pay(job: dict) -> float | None:
    low, high = job.get("salary_min"), job.get("salary_max")
    return (low + high) / 2 if low and high else None


def values(jobs: list[dict], profile: dict, query: dict, prefs: dict) -> dict[str, dict[str, tuple[float, str]]]:
    """Nilai 0..1 dan penjelasan per prioritas. Yang tidak diketahui dari iklan tidak dimasukkan."""
    answers = PreferenceAnswers(**(prefs["answers"] or {}))
    pays = [p for j in jobs if (p := _pay(j)) is not None]
    liked = [s["data"]["industry"] for s in prefs["signals"] if s["data"].get("industry")]
    have = {s["name"].lower() for s in profile.get("skills", [])}
    city = query.get("city") or profile.get("city", "")
    result = {}
    for job in jobs:
        v: dict[str, tuple[float, str]] = {}
        mode, text = job.get("work_mode") or "", job.get("description") or ""

        pay = _pay(job)
        if pay is not None:
            spread = max(pays) - min(pays)
            x = (pay - min(pays)) / spread if spread else 0.5
            v["pay"] = (x, "Gajinya termasuk yang tertinggi di hasil ini." if x >= 0.7
                        else "Gajinya di sisi bawah dibanding hasil lain.")

        parts, about = [], []
        wanted = answers.work_mode or query.get("work_mode") or ""
        if mode and wanted:
            near = {mode, wanted} in ({"hybrid", "remote"}, {"hybrid", "onsite"})
            parts.append(1.0 if mode == wanted else 0.5 if near else 0.0)
            about.append(MODES[mode])
        local = job.get("region") or job.get("city")
        # Sebagian iklan hanya menulis "Indonesia", jadi kotanya tidak diketahui.
        if city and (mode == "remote" or (local and local != "Indonesia")):
            parts.append(float(mode == "remote" or city in (job.get("region"), job.get("city"))))
            about.append("bisa dari mana saja" if mode == "remote" else f"di {job.get('city')}")
        if parts:
            detail = ", ".join(about)
            x = sum(parts) / len(parts)
            v["place"] = (x, f"{detail[:1].upper()}{detail[1:]}, " + (
                "sesuai yang Anda inginkan." if x >= 0.7 else "kurang sesuai keinginan Anda."))

        if text:
            new = [s for s in job.get("skills") or [] if s.lower() not in have]
            senior, learning = bool(SENIOR.search(job["title"])), bool(LEARNING.search(text))
            x = 0.25 + 0.3 * senior + 0.25 * bool(new) + 0.2 * learning
            why = [*(["posisinya lebih senior"] if senior else []), *(["ada pelatihan atau mentoring"] if learning else []),
                   *([f"Anda bisa mempelajari {new[0]}"] if new else [])]
            v["growth"] = (x, f"Ruang berkembang: {', '.join(why)}." if why
                           else "Iklannya tidak menunjukkan ruang berkembang yang jelas.")

        parts, why = [], []
        if hours := job.get("hours_week"):
            parts.append(max(0.0, min(1.0, (50 - hours) / 12)))
            why.append(f"{hours} jam kerja per minggu")
        if mode:
            parts.append({"remote": 1.0, "hybrid": 0.7, "onsite": 0.3}[mode])
            commute = CITIES.get(local or "", {}).get("commute_minutes")
            why.append("tanpa perjalanan" if mode == "remote" else
                       f"{MODES[mode]}, perkiraan perjalanan {commute} menit" if commute else MODES[mode])
        if HEAVY.search(text):
            parts.append(0.1)
            why.append("iklannya menyebut shift, lembur, atau akhir pekan")
        if parts:
            detail = ", ".join(why)
            v["balance"] = (sum(parts) / len(parts), f"{detail[:1].upper()}{detail[1:]}.")

        industry = COMPANY_INDUSTRY.get(job.get("company", ""))
        if industry and (answers.industries or liked):
            if industry in answers.industries:
                v["field"] = (1.0, f"Bidang {industry}, yang Anda minati.")
            elif answers.industries:
                v["field"] = (0.2, f"Bidang {industry}, di luar yang Anda pilih.")
            else:
                share = liked.count(industry) / len(liked)
                v["field"] = (0.2 + 0.8 * share, f"Bidang {industry}, " + (
                    "yang sering Anda pilih." if share >= 0.5 else "jarang Anda pilih."))
        result[job["id"]] = v
    return result


def personalize(results: list[dict], profile: dict, query: dict, prefs: dict) -> list[dict]:
    """Menambahkan `fit` dan mengurutkan ulang lowongan yang lolos batas.

    Yang hampir cocok tetap urut menurut skor CV, supaya posisi yang jauh dari CV tidak naik hanya karena nyaman.
    """
    if not active(prefs):
        plain = [{**r, "fit": None} for r in results]
        return sorted(plain, key=lambda r: (-r["score"], r["job"]["id"]))
    w = {k: x["share"] for k, x in weights(prefs).items()}
    known = values([r["job"] for r in results], profile, query, prefs)
    done = []
    for r in results:
        v = known[r["job"]["id"]]
        coverage = sum(w[k] for k in v)
        score = int(100 * sum(w[k] * v[k][0] for k in v) / coverage + 1e-9) if coverage >= MIN_COVERAGE else None
        ranked = sorted(v, key=lambda k: -w[k])
        good = [v[k][1] for k in sorted(ranked, key=lambda k: -w[k] * v[k][0]) if v[k][0] >= 0.7][:2]
        bad = [v[k][1] for k in ranked[:2] if v[k][0] <= 0.35][:1]
        done.append({**r, "fit": {
            "score": score, "reasons": good, "cautions": bad,
            "parts": [{"label": DIMENSIONS[k], "weight": round(100 * w[k]),
                       "value": round(100 * v[k][0]) if k in v else None} for k in sorted(w, key=lambda k: -w[k])],
        }})
    return sorted(done, key=lambda r: (not r["strong"], r["strong"] and r["fit"]["score"] is None,
                                       -(r["fit"]["score"] or 0) if r["strong"] else 0, -r["score"], r["job"]["id"]))


# ---- Belajar dari perilaku ----
def _contrast(chosen: list[dict], others: list[dict], known: dict) -> dict[str, float]:
    """Selisih rata-rata antara yang dipilih dan yang dilewati, dibatasi per kejadian."""
    dims = {}
    for key in DIMENSIONS:
        a = [known[j["id"]][key][0] for j in chosen if key in known[j["id"]]]
        b = [known[j["id"]][key][0] for j in others if key in known[j["id"]]]
        if a and b:
            shift = max(-STEP, min(STEP, (sum(a) / len(a) - sum(b) / len(b)) * 0.3))
            if abs(shift) >= 0.02:
                dims[key] = round(shift, 3)
    return dims


def _phrase(dims: dict[str, float]) -> str:
    up = [DIMENSIONS[k].lower() for k in sorted(dims, key=lambda k: -dims[k]) if dims[k] > 0][:2]
    if up:
        return "lebih mementingkan " + " dan ".join(up)
    return "kurang mementingkan " + DIMENSIONS[min(dims, key=dims.get)].lower()


def shown(results: list[dict]) -> list[dict]:
    strong = [r for r in results if r["strong"]]
    return strong if len(strong) >= 5 else strong + [r for r in results if not r["strong"]][:NEAR_SHOWN]


def learn_choice(db: Database, user_id: str, key: str, action: str, pool: list[dict], chosen_ids: set[str],
                 profile: dict, query: dict) -> None:
    """Memilih semua atau hanya satu-satunya lowongan tidak mengajarkan apa pun."""
    chosen = [j for j in pool if j["id"] in chosen_ids]
    others = [j for j in pool if j["id"] not in chosen_ids]
    db.execute("DELETE FROM signals WHERE id=? AND user_id=?", key, user_id)
    if not chosen or not others:
        return
    dims = _contrast(chosen, others, values(pool, profile, query, load(db, user_id)))
    found = [i for j in chosen if (i := COMPANY_INDUSTRY.get(j["company"]))]
    top = max(found, key=found.count) if found else ""
    industry = top if found and found.count(top) * 2 > len(chosen) else ""
    if not dims and not industry:
        return
    meaning = [*([_phrase(dims)] if dims else []), *([f"tertarik pada bidang {industry}"] if industry else [])]
    remember(db, user_id, key, f"{action}: Anda tampak {' dan '.join(meaning)}.", dims=dims, industry=industry)


def learn_letter(db: Database, user_id: str, app: dict, body: str) -> None:
    before, after = len(app["body"].split()), len(body.split())
    if app["body"].split() == body.split():
        return
    change = "shorter" if after < 0.8 * before else "longer" if after > 1.2 * before else ""
    what = {"shorter": "Anda memendekkan surat", "longer": "Anda memanjangkan surat", "": "Anda menyunting surat"}[change]
    remember(db, user_id, f"{app['id']}-letter", f"{what} untuk {app['job']['company']}. Gayanya dipakai sebagai contoh.",
             length=change, sample=style_sample(body))


def learn_story(db: Database, user_id: str, key: str, chapter: dict, picked: int) -> None:
    """Keputusan di simulator dibandingkan dengan pilihan lain di babak yang sama."""
    def dims_of(e: Effects) -> dict[str, float]:
        return {"pay": e.savings / 30e6 + e.income_pct / 20, "growth": e.career / 20,
                "balance": e.free_hours / 10 - e.stress / 20}
    options = [dims_of(Effects(**c["effects"])) for c in chapter["choices"]]
    if len(options) < 2:
        return
    rest = [o for i, o in enumerate(options) if i != picked]
    dims = {}
    for k in options[picked]:
        shift = max(-STEP, min(STEP, (options[picked][k] - sum(o[k] for o in rest) / len(rest)) * 0.1))
        if abs(shift) >= 0.02:
            dims[k] = round(shift, 3)
    if dims:
        remember(db, user_id, key, f"Di simulator Anda memilih \"{chapter['choices'][picked]['label']}\": "
                                   f"Anda tampak {_phrase(dims)}.", dims=dims)


def refresh_waiting(db: Database, user_id: str) -> None:
    """Hasil yang sedang dilihat ikut diurutkan ulang saat preferensi berubah."""
    prefs = load(db, user_id)
    for s in db.all("SELECT id, profile, query, results FROM sessions WHERE user_id=? AND status='waiting' "
                    "AND step='select_jobs'", user_id):
        if s["results"]:
            results = personalize(s["results"], s["profile"], s["query"], prefs)
            # Sesi yang sudah dilanjutkan sementara itu tidak ditimpa.
            db.execute("UPDATE sessions SET results=? WHERE id=? AND status='waiting' AND step='select_jobs'",
                       db.encode("results", results), s["id"])
