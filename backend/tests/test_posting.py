"""Lowongan yang ditempel pengguna: dibaca, dinilai, lalu melewati alur kirim yang sama."""
import pytest

from app.schemas import Posting
from app.services.ai import NO_COMPANY, UserError, read_posting_by_rules
from app.services.posting import MAX_OWN, build_job
from tests.test_app import running  # noqa: F401

AD = """LOWONGAN KERJA
PT Maju Jaya Indonesia membuka kesempatan untuk posisi:
Data Analyst
Penempatan: Jakarta Selatan (Hybrid)
Kualifikasi:
- Pengalaman minimal 2 tahun
- Menguasai SQL, Python, dan Tableau
Gaji Rp9.000.000 - Rp12.000.000
Kirim CV ke rekrutmen@majujaya.example
Info umum: halo@majujaya.example
Proses rekrutmen tidak dipungut biaya."""


def read(text: str) -> dict:
    return build_job(text, read_posting_by_rules(text))


def test_rules_read_a_typical_ad():
    job = read(AD)
    assert (job["title"], job["company"]) == ("Data Analyst", "PT Maju Jaya Indonesia")
    assert (job["city"], job["region"], job["work_mode"]) == ("Jakarta", "Jakarta", "hybrid")
    assert job["email"] == "rekrutmen@majujaya.example" and job["min_years"] == 2
    assert set(job["skills"]) == {"SQL", "Python", "Tableau"}  # bukan "Rekrutmen" dari alamat emailnya
    assert "Rekrutmen" in read("Dicari: HR Recruiter\nPaham proses rekrutmen. CV ke hr@toko.example")["skills"]
    assert not job["asks_fee"]


@pytest.mark.parametrize("text, title", [
    ("Dicari: Admin Gudang\nPenempatan Bogor. Kirim lamaran ke hr@toko.example", "Admin Gudang"),
    ("We are hiring a Product Designer in Bandung, apply to jobs@studio.example", "Product Designer"),
    ("LOKER BANDUNG\nBarista\nFresh graduate boleh. CV ke kopi@kedai.example", "Barista"),
])
def test_rules_read_short_ads(text, title):
    job = read(text)
    assert job["title"] == title and job["company"] == NO_COMPANY


def test_address_must_be_written_in_the_ad():
    text = "Posisi: Data Analyst. Lamar di https://karier.example/da atau tanya lewat telepon."
    job = build_job(text, Posting(title="Data Analyst", email="karangan@model.example"))
    assert job["email"] == "" and job["url"] == "https://karier.example/da"
    with pytest.raises(UserError, match="alamat email"):
        build_job("Posisi: Data Analyst di Jakarta, hubungi kami segera.", Posting(title="Data Analyst", email="a@b.example"))
    with pytest.raises(UserError, match="Posisi"):
        build_job("Resep rendang untuk akhir pekan, tanya ibu@dapur.example", Posting())


def test_ads_asking_for_money_are_flagged():
    assert read(AD.replace("tidak dipungut biaya", "dikenakan biaya seragam Rp300.000"))["asks_fee"]
    job = read("Dicari: Admin Data\nWajib transfer biaya seragam Rp300.000\nCV ke hr@toko.example")
    assert job["asks_fee"] and job["salary_text"] == ""  # biaya bukan gaji


@pytest.mark.asyncio
async def test_pasted_job_goes_through_approval_to_reply(running, monkeypatch):  # noqa: F811
    core, sent = running.app.state.core, []
    original = core.outbox.send

    async def spy(user_id, app, attachments):
        sent.append(app["job"]["email"])
        return await original(user_id, app, attachments)
    monkeypatch.setattr(core.outbox, "send", spy)
    s = await running.to_results()
    sid, before = s["id"], len(s["results"])
    job_id = (await running.call("POST", f"/sessions/{sid}/jobs", json={"text": AD}))["job_id"]
    # Spasi dan huruf besar yang berbeda tetap iklan yang sama.
    await running.call("POST", f"/sessions/{sid}/jobs", 409, json={"text": AD.upper().replace("\n", "\n\n")})
    s = await running.session(sid)
    assert len(s["results"]) == before + 1
    own = next(r for r in s["results"] if r["job"]["id"] == job_id)
    assert own["job"]["source"] == "tempel" and own["score"] > 0 and sent == []

    # Pencarian ulang mengganti hasil, tetapi iklan yang ditempel tetap ada.
    await running.resume(sid, "select_jobs", {"action": "search", "query": {"title": "Product Designer"}})
    s = await running.session(sid)
    assert [r["job"]["id"] for r in s["results"] if r["job"]["source"] == "tempel"] == [job_id]

    await running.resume(sid, "select_jobs", {"job_ids": [job_id]})
    s = await running.session(sid)
    assert s["step"] == "approve" and "Data Analyst" in s["applications"][0]["subject"] and sent == []
    await running.call("POST", f"/sessions/{sid}/jobs", 409, json={"text": AD + " lagi"})
    await running.call("PATCH", "/me", json={"phone": "081234567890", "wa_opt_in": True})
    await running.resume(sid, "approve", {"application_ids": [s["applications"][0]["id"]]})
    assert sent == ["rekrutmen@majujaya.example"]

    user_id = core.db.one("SELECT user_id FROM sessions WHERE id=?", sid)["user_id"]
    await running.app.state.runner.check_inbox(user_id)
    [app] = await running.call("GET", "/applications")
    assert app["replies"]
    assert any("PT Maju Jaya Indonesia" in m["body"] or "balasan baru" in m["body"]
               for m in await running.call("GET", "/whatsapp"))


@pytest.mark.asyncio
async def test_bad_ads_change_nothing(running):  # noqa: F811
    s = await running.to_results()
    url = f"/sessions/{s['id']}/jobs"
    await running.call("POST", url, 422, json={"text": "pendek"})
    assert "email" in (await running.call("POST", url, 422, json={
        "text": "Dicari: Admin Gudang untuk penempatan Bogor, segera hubungi kami."}))["detail"]
    assert (await running.session(s["id"]))["results"] == s["results"]
    for i in range(MAX_OWN):
        await running.call("POST", url, json={"text": f"Dicari: Admin Gudang {i}\nKirim lamaran ke hr{i}@toko.example"})
    await running.call("POST", url, 409, json={"text": "Dicari: Kasir Toko\nKirim lamaran ke kasir@toko.example"})
