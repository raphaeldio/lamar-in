"""Jooble: alamat per negara, dan kunci yang tidak pernah bocor ke log."""
import httpx
import pytest
from pydantic import ValidationError

from app.config import Settings
from app.schemas import JobQuery
from app.services.ai import UserError
from app.services.jobs import JoobleJobs

QUERY = JobQuery(title="Data Analyst", city="Jakarta")


def source(handler, **extra) -> JoobleJobs:
    return JoobleJobs(Settings(_env_file=None, jooble_api_key="RAHASIA", **extra), httpx.MockTransport(handler))


@pytest.mark.asyncio
async def test_country_host_is_used():
    seen = []

    def handler(request):
        seen.append(request.url.host)
        return httpx.Response(200, json={"jobs": [
            {"id": 1, "title": "Data Analyst", "company": "PT Contoh", "location": "Jakarta", "link": "https://id.jooble.org/1"}]})
    [job] = await source(handler, jooble_host="id.jooble.org").search(QUERY)
    await source(handler).search(QUERY)
    assert seen == ["id.jooble.org", "jooble.org"] and job["company"] == "PT Contoh"


@pytest.mark.asyncio
async def test_rejected_key_is_explained_without_leaking(caplog):
    with pytest.raises(UserError):
        await source(lambda _: httpx.Response(403, text="Forbidden"), jooble_host="id.jooble.org").search(QUERY)
    assert "403" in caplog.text and "id.jooble.org" in caplog.text and "RAHASIA" not in caplog.text


def test_key_is_never_sent_to_other_domains():
    for host in ("jahat.example", "jooble.org.jahat.example", "jooble.org/x"):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, jooble_host=host)
