import json
import logging
import re

import httpx

from ..config import ROOT, Settings
from ..lexicon import title_match
from ..schemas import JobQuery
from .ai import UserError

log = logging.getLogger(__name__)
DATA = ROOT / "app" / "data"
CITIES: dict[str, dict] = json.loads((DATA / "cities.json").read_text(encoding="utf-8"))


class SampleJobs:
    live = False

    def __init__(self):
        self.jobs = json.loads((DATA / "jobs.json").read_text(encoding="utf-8"))

    async def search(self, query: JobQuery) -> list[dict]:
        # Sama seperti papan asli: hanya posisi yang berkaitan dengan pencarian.
        return [j for j in self.jobs if title_match(query.title, f"{j['title']} {j['field']}") > 0]


class JoobleJobs:
    live = True

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self._key, self.host, self.transport = settings.jooble_api_key, settings.jooble_host, transport

    async def search(self, query: JobQuery) -> list[dict]:
        try:
            async with httpx.AsyncClient(timeout=20, transport=self.transport) as client:
                r = await client.post(f"https://{self.host}/api/{self._key}",
                                      json={"keywords": query.title, "location": query.city or "Indonesia"})
                r.raise_for_status()
                items = r.json().get("jobs", [])
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            log.warning("Jooble (%s) menolak permintaan: kode %s%s", self.host, code,
                        ". Periksa apakah kuncinya untuk negara ini." if code in (401, 403) else "")
            raise UserError("Sumber lowongan sedang tidak bisa dihubungi. Coba lagi sebentar lagi.") from None
        except (httpx.HTTPError, ValueError) as exc:
            # Pesan httpx memuat URL berisi kunci, jadi hanya jenisnya yang dicatat.
            log.warning("Jooble gagal: %s", type(exc).__name__)
            raise UserError("Sumber lowongan sedang tidak bisa dihubungi. Coba lagi sebentar lagi.") from None
        return [self._normalize(i) for i in items[:60] if str(i.get("link", "")).startswith("https://")]

    @staticmethod
    def _normalize(item: dict) -> dict:
        text = re.sub(r"<[^>]+>|&nbsp;", " ", item.get("snippet") or "")
        low = text.lower()
        return {
            "id": f"jooble-{item.get('id')}", "title": re.sub(r"<[^>]+>", "", item.get("title") or "")[:200],
            "company": (item.get("company") or "Perusahaan tidak disebutkan")[:200],
            "city": (item.get("location") or "")[:80],
            "work_mode": "remote" if "remote" in low else "hybrid" if "hybrid" in low else "",
            "salary_min": None, "salary_max": None, "salary_text": (item.get("salary") or "")[:80],
            "min_years": None, "skills": [], "credentials": [], "hours_week": None,
            "description": " ".join(text.split())[:1500], "email": "", "url": item["link"], "source": "Jooble",
        }
