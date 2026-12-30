"""Sumber lowongan asli, diuji dengan jawaban API tiruan."""
import time

import httpx
import pytest

from app.config import Settings
from app.schemas import JobQuery, Profile, Skill
from app.services.ai import UserError, score_by_rules
from app.services.boards import JobBoards, job_skills, location, min_years, plain

pytestmark = pytest.mark.asyncio
NOW = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
COMPANIES = [{"platform": p, "board": "acme", "name": "Acme"} for p in ("smartrecruiters", "lever", "greenhouse", "ashby")]
AD = "<p>Need SQL and Python.</p><ul><li>3+ years of experience</li></ul>"


def posting(id, date=NOW):
    return {"id": id, "name": "Data Analyst", "company": {"identifier": "Acme"}, "releasedDate": date,
            "location": {"city": "Kuta", "region": "Bali", "remote": False, "hybrid": True}}


class Web:
    def __init__(self):
        self.calls, self.down = [], set()

    def __call__(self, request: httpx.Request) -> httpx.Response:
        host, path = request.url.host, request.url.path
        self.calls.append(str(request.url))
        if any(d in host for d in self.down):
            return httpx.Response(500)
        if "smartrecruiters" in host:
            if path.endswith("/postings"):
                return httpx.Response(200, json={"totalFound": 2, "content": [
                    posting("1"), posting("2", "2019-01-01T00:00:00Z")]})
            return httpx.Response(200, json={"postingUrl": "https://jobs.smartrecruiters.com/Acme/1-x", "jobAd": {
                "sections": {"qualifications": {"text": AD + "<p>Kirim ke hr@acme.test</p>"}}}})
        if "lever" in host:
            job = {"id": "a", "text": "Data Analyst", "country": "ID", "createdAt": time.time() * 1000,
                   "workplaceType": "onsite", "hostedUrl": "https://jobs.lever.co/acme/a",
                   "categories": {"location": "Jakarta"}, "lists": [{"text": "Syarat", "content": AD}]}
            return httpx.Response(200, json=[job, {**job, "id": "b", "country": "SG"}])
        if "greenhouse" in host:
            job = {"id": 7, "title": "Data Analyst", "location": {"name": "Singapore; Jakarta, Indonesia"},
                   "absolute_url": "https://job-boards.greenhouse.io/acme/7", "updated_at": NOW,
                   "content": "&lt;p&gt;SQL &amp;amp; Tableau&lt;/p&gt;"}
            return httpx.Response(200, json={"jobs": [job, {**job, "id": 8, "absolute_url": "javascript:alert(1)"}]})
        return httpx.Response(200, json={"jobs": [{
            "id": "z", "title": "Data Analyst", "location": "ID - Jakarta", "publishedAt": NOW,
            "jobUrl": "https://jobs.ashbyhq.com/acme/z", "descriptionPlain": "SQL"}]})


def boards(tmp_path, web):
    return JobBoards(Settings(_env_file=None, var_dir=tmp_path), COMPANIES, httpx.MockTransport(web))


async def test_collects_only_open_indonesian_jobs(tmp_path):
    web = Web()
    jobs = {j["id"]: j for j in await boards(tmp_path, web).search(JobQuery(title="Analis Data", city="Jakarta"))}
    assert set(jobs) == {"smartrecruiters-1", "lever-a", "greenhouse-7", "ashby-z"}  # usang, SG, dan url jahat dibuang
    kuta = jobs["smartrecruiters-1"]
    assert (kuta["city"], kuta["region"], kuta["work_mode"], kuta["min_years"]) == ("Kuta", "Denpasar", "hybrid", 3)
    assert kuta["skills"] == ["SQL", "Python"]
    assert all(j["email"] == "" for j in jobs.values())  # alamat di isi iklan tidak pernah dipakai
    assert jobs["greenhouse-7"]["description"] == "SQL & Tableau"
    # Data tersimpan: pencarian dan server berikutnya tidak meminta ulang.
    before = len(web.calls)
    assert len(await boards(tmp_path, web).search(JobQuery(title="data analyst"))) == 4
    assert len(web.calls) == before


async def test_failures(tmp_path):
    web = Web()
    web.down = {"lever"}
    assert len(await boards(tmp_path / "", web).search(JobQuery(title="Data Analyst"))) == 3
    web.down = {"."}
    (tmp_path / "baru").mkdir()
    source = boards(tmp_path / "baru", web)
    with pytest.raises(UserError):
        await source.search(JobQuery(title="Data Analyst"))
    web.down = set()
    assert len(await source.search(JobQuery(title="Data Analyst"))) == 4
    assert await source.search(JobQuery(title="Astronaut")) == []


async def test_reading_ads():
    assert min_years("Founded 20 years ago. Minimum 2-4 years of relevant experience") == 2
    assert min_years("We have served Indonesia for 15 years") is None
    assert job_skills("You excel and react fast") == [] and job_skills("Advanced Excel") == ["Excel"]
    assert location("Bekasi, Indonesia") == ("Bekasi", "")
    assert plain("<li>a</li><li>b</li>") == "a\nb"


async def test_one_inferred_skill_is_not_a_full_match():
    job = {"id": "x", "title": "Data Analyst", "skills": ["SQL"], "skills_inferred": True, "min_years": 1}
    profile = Profile(skills=[Skill(name="SQL")], years_experience=4)
    assert score_by_rules(profile, JobQuery(title="Data Analyst"), job).skills == pytest.approx(1 / 3)
