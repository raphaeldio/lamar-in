"""Lowongan asli dari API papan lowongan publik yang dipakai perusahaan di situs karier mereka.

Greenhouse, Lever, SmartRecruiters, dan Ashby menyediakan API baca resmi tanpa kunci. Tidak ada halaman web
yang di-scrape, dan tidak ada lamaran yang dikirim lewat API ini.
"""
import asyncio
import html
import json
import logging
import re
import time
from datetime import datetime

import httpx

from ..config import ROOT, Settings
from ..lexicon import find_skills, title_match
from ..schemas import JobQuery
from .ai import UserError

log = logging.getLogger(__name__)
COMPANIES = json.loads((ROOT / "app" / "data" / "companies.json").read_text(encoding="utf-8"))
REFRESH = 6 * 3600
RETRY = 60  # jeda sebelum mencoba lagi setelah ada papan yang gagal
MAX_AGE = 365 * 86400  # sebagian papan masih memuat lowongan bertahun-tahun lalu
LIMIT = 60

REGIONS = {
    "Denpasar": r"bali|denpasar|kuta|ubud|seminyak|sanur|nusa dua|jimbaran|canggu|legian|badung|gianyar|uluwatu",
    "Jakarta": "jakarta", "Tangerang": "tangerang|bsd|serpong", "Bogor": "bogor", "Bandung": "bandung",
    "Yogyakarta": "yogyakarta|jogja", "Surabaya": "surabaya", "Semarang": "semarang",
}
INDONESIA = re.compile(r"\b(?:indonesia|bekasi|depok|medan|makassar|palembang|lombok|batam|"
                       + "|".join(REGIONS.values()) + r")\b", re.I)
YEARS = re.compile(r"(\d{1,2})\s*\+?\s*(?:(?:-|–|to|sampai|hingga)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?|tahun)\b", re.I)


def plain(markup: str) -> str:
    """HTML menjadi teks biasa dengan baris tetap terpisah."""
    text = html.unescape(markup or "")  # Greenhouse mengirim HTML yang di-escape
    text = re.sub(r"<(?:br|/p|/li|/div|/h\d|/ul)\b[^>]*>", "\n", text, flags=re.I)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text)).replace("\u200b", "")
    return "\n".join(line for raw in text.splitlines() if (line := " ".join(raw.split())))


def job_skills(text: str) -> list[str]:
    found = list(find_skills(text))
    # "excel" dan "react" juga kata kerja biasa dalam bahasa Inggris.
    ambiguous = {"Excel": r"\bExcel\b|[Ss]preadsheet", "React": r"\bReact\b"}
    return [s for s in found if s not in ambiguous or re.search(ambiguous[s], text)]


def min_years(text: str) -> int | None:
    """Syarat pengalaman hanya bila kata pengalaman tertulis dekat angkanya."""
    for m in YEARS.finditer(text):
        before = re.split(r"[.\n]", text[max(0, m.start() - 60):m.start()])[-1]
        after = re.split(r"[.\n]", text[m.end():m.end() + 60])[0]
        near = f"{before} {after}".lower()
        if ("experience" in near or "pengalaman" in near) and int(m[1]) <= 20:
            return int(m[1])
    return None


def location(text: str) -> tuple[str, str]:
    """(nama kota untuk ditampilkan, kota pada data biaya hidup)."""
    part = next((p for p in text.split(";") if INDONESIA.search(p)), text)
    region = next((r for r, pattern in REGIONS.items() if re.search(rf"\b(?:{pattern})\b", part, re.I)), "")
    names = [n.strip() for n in re.split(r",| - |\(", part) if len(n.strip()) > 2]
    city = region if region and region != "Denpasar" else (names[0].title() if names else "Indonesia")
    return city[:80], region


def stamp(value) -> float:
    if isinstance(value, (int, float)):
        return value / 1000
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def make(company: dict, *, id, title, place, url, posted, mode="", text="", category="", detail="",
         entry=False) -> dict:
    city, region = location(place)
    job = {
        "id": f"{company['platform']}-{id}", "title": " ".join(title.split())[:200], "company": company["name"],
        "city": city, "region": region, "work_mode": mode, "salary_min": None, "salary_max": None, "salary_text": "",
        "min_years": 0 if entry else None, "skills": [], "skills_inferred": True, "credentials": [],
        "hours_week": None, "description": "",
        # Papan publik tidak memuat email HR. Alamat di isi iklan tidak dipakai karena belum tentu untuk lamaran.
        "email": "", "url": url, "source": company["platform"], "posted": posted, "category": category,
        "detail": detail,
    }
    return with_text(job, text) if text else job


def with_text(job: dict, text: str) -> dict:
    years = min_years(text)
    return {**job, "description": text[:4000], "skills": job_skills(text), "detail": "",
            "min_years": years if years is not None else job["min_years"]}


class JobBoards:
    live = True

    def __init__(self, settings: Settings, companies: list[dict] = COMPANIES,
                 transport: httpx.AsyncBaseTransport | None = None, extra=None):
        self.companies, self.transport, self.extra = companies, transport, extra
        self.file = settings.var_dir / "jobs_cache.json"
        self.boards: dict[str, dict] = {}  # papan -> {"at", "jobs"}
        self.tried = 0.0
        self.lock = asyncio.Lock()
        try:
            self.boards = json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=20, transport=self.transport, limits=httpx.Limits(max_connections=6))

    async def search(self, query: JobQuery) -> list[dict]:
        extra = []
        if self.extra:
            try:
                extra = await self.extra.search(query)
            except UserError:
                log.warning("Sumber tambahan gagal, melanjutkan dengan papan lowongan.")
        jobs = await self.catalog()
        if not jobs and not extra and not self.boards:
            raise UserError("Sumber lowongan sedang tidak bisa dihubungi. Periksa koneksi internet, lalu coba lagi.")

        def relevance(job: dict) -> float:
            fit = 2 * title_match(query.title, job["title"]) + 0.5 * title_match(query.title, job["category"])
            return fit + 0.4 * bool(query.city and query.city == job["region"]) if fit else 0
        ranked = sorted(jobs, key=lambda j: (-relevance(j), -j["posted"]))
        chosen = [j for j in ranked if relevance(j) > 0][:LIMIT]
        return await self._complete(chosen) + extra

    async def catalog(self) -> list[dict]:
        async with self.lock:
            now = time.time()
            keys = {f"{c['platform']}/{c['board']}": c for c in self.companies}
            stale = [k for k in keys if now - self.boards.get(k, {"at": 0})["at"] > REFRESH]
            if stale and now - self.tried > RETRY:
                self.tried = now
                async with self._client() as client:
                    fetched = await asyncio.gather(*(self._board(client, keys[k]) for k in stale))
                for key, jobs in zip(stale, fetched):
                    if jobs is not None:  # papan yang gagal tetap memakai data terakhirnya
                        known = {j["id"]: j for j in self.boards.get(key, {"jobs": []})["jobs"] if j["description"]}
                        self.boards[key] = {"at": now, "jobs": [
                            known[j["id"]] if j["detail"] and j["id"] in known
                            and known[j["id"]]["posted"] == j["posted"] else j for j in jobs]}
                if all(jobs is None for jobs in fetched):
                    self.tried = 0.0 if not self.boards else now
                self._save()
            unique = {j["id"]: j for k in keys for j in self.boards.get(k, {"jobs": []})["jobs"]
                      if now - j["posted"] <= MAX_AGE}
            return list(unique.values())

    def _save(self) -> None:
        temp = self.file.with_suffix(".tmp")
        temp.write_text(json.dumps(self.boards, ensure_ascii=False), encoding="utf-8")
        temp.replace(self.file)

    async def _board(self, client: httpx.AsyncClient, company: dict) -> list[dict] | None:
        try:
            jobs = await getattr(self, f"_{company['platform']}")(client, company)
            return [j for j in jobs if j["url"].startswith("https://")]
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
            log.warning("Papan %s/%s gagal: %s", company["platform"], company["board"], type(exc).__name__)
            return None

    @staticmethod
    async def _get(client: httpx.AsyncClient, url: str, **params):
        r = await client.get(url, params=params)
        r.raise_for_status()
        return r.json()

    async def _complete(self, jobs: list[dict]) -> list[dict]:
        """SmartRecruiters memisahkan isi iklan, jadi diambil hanya untuk lowongan yang relevan."""
        if not any(j["detail"] for j in jobs):
            return jobs

        async with self._client() as client:
            async def one(job: dict) -> dict:
                if not job["detail"]:
                    return job
                try:
                    data = await self._get(client, job["detail"])
                    parts = data["jobAd"]["sections"]
                    text = "\n".join(plain((parts.get(k) or {}).get("text", ""))
                                     for k in ("jobDescription", "qualifications", "additionalInformation"))
                    return with_text({**job, "url": data.get("postingUrl") or job["url"]}, text)
                except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
                    log.warning("Isi lowongan %s gagal: %s", job["id"], type(exc).__name__)
                    return job
            done = await asyncio.gather(*(one(j) for j in jobs))
        async with self.lock:
            fresh = {j["id"]: j for j in done if not j["detail"]}
            for board in self.boards.values():
                board["jobs"] = [fresh.get(j["id"], j) for j in board["jobs"]]
            self._save()
        return list(done)

    async def _smartrecruiters(self, client, company) -> list[dict]:
        base = f"https://api.smartrecruiters.com/v1/companies/{company['board']}/postings"
        items, total = [], 1
        while len(items) < min(total, 500):
            page = await self._get(client, base, country="id", limit=100, offset=len(items))
            if not page["content"]:
                break
            items += page["content"]
            total = page["totalFound"]
        jobs = []
        for i in items:
            place = i["location"]
            mode = "remote" if place.get("remote") else "hybrid" if place.get("hybrid") else ""
            jobs.append(make(
                company, id=i["id"], title=i["name"], posted=stamp(i["releasedDate"]), mode=mode,
                place=", ".join(filter(None, [place.get("city"), place.get("region"), "Indonesia"])),
                url=f"https://jobs.smartrecruiters.com/{i['company']['identifier']}/{i['id']}",
                category=" ".join((i.get(k) or {}).get("label", "") for k in ("function", "department")),
                detail=f"{base}/{i['id']}",
                entry=(i.get("experienceLevel") or {}).get("id") in ("internship", "entry_level")))
        return jobs

    async def _lever(self, client, company) -> list[dict]:
        jobs = []
        for i in await self._get(client, f"https://api.lever.co/v0/postings/{company['board']}", mode="json"):
            cat = i.get("categories") or {}
            if i.get("country") != "ID":
                continue
            lists = "\n".join(f"{x['text']}\n{plain(x['content'])}" for x in i.get("lists") or [])
            mode = i.get("workplaceType", "")
            jobs.append(make(
                company, id=i["id"], title=i["text"], place=cat.get("location") or "Indonesia", url=i["hostedUrl"],
                posted=stamp(i["createdAt"]), mode=mode if mode in ("onsite", "hybrid", "remote") else "",
                text=lists or i.get("descriptionPlain", ""),
                category=f"{cat.get('department', '')} {cat.get('team', '')}"))
        return jobs

    async def _greenhouse(self, client, company) -> list[dict]:
        data = await self._get(client, f"https://boards-api.greenhouse.io/v1/boards/{company['board']}/jobs",
                               content="true")
        return [make(
            company, id=i["id"], title=i["title"], place=i["location"]["name"], url=i["absolute_url"],
            posted=stamp(i.get("first_published") or i["updated_at"]),
            mode="remote" if "remote" in i["location"]["name"].lower() else "", text=plain(i["content"]),
            category=" ".join(d["name"] for d in i.get("departments") or []))
            for i in data["jobs"] if INDONESIA.search((i.get("location") or {}).get("name") or "")]

    async def _ashby(self, client, company) -> list[dict]:
        data = await self._get(client, f"https://api.ashbyhq.com/posting-api/job-board/{company['board']}")
        jobs = []
        for i in data["jobs"]:
            place = ";".join([i.get("location") or "", *(s.get("location") or "" for s in i.get("secondaryLocations") or [])])
            if not i.get("isListed", True) or not INDONESIA.search(place):
                continue
            mode = (i.get("workplaceType") or ("remote" if i.get("isRemote") else "")).lower()
            jobs.append(make(
                company, id=i["id"], title=i["title"], place=re.sub(r"\bID - ", "", place), url=i["jobUrl"],
                posted=stamp(i["publishedAt"]), mode=mode if mode in ("onsite", "hybrid", "remote") else "",
                text=i.get("descriptionPlain", ""), category=i.get("department") or ""))
        return jobs
