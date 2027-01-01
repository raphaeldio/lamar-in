"""Profil Karier Pribadi: urutan, pembelajaran, dan kendali pengguna."""
import pytest

from app import personal
from app.main import create_app
from test_app import Client, settings

pytestmark = pytest.mark.asyncio
REMOTE = {"top": "place", "work_mode": "remote"}


@pytest.fixture
async def running(tmp_path):
    app = create_app(settings(tmp_path), watch_inbox=False)
    async with app.router.lifespan_context(app):
        yield await Client(app).login()


async def answer(client, **answers):
    return await client.call("PUT", "/preferences", json={"answers": answers})


def order(session):
    return [r["job"]["id"] for r in session["results"]]


def scores(session):
    return {r["job"]["id"]: (r["score"], r["strong"]) for r in session["results"]}


def signal(**dims):
    return {"data": {"dims": dims}}


async def test_order_changes_but_match_score_does_not(running):
    plain = await running.to_results()
    assert all(r["fit"] is None for r in plain["results"])
    await answer(running, **REMOTE)
    fitted = await running.to_results()
    assert scores(fitted) == scores(plain)
    assert order(fitted) != order(plain)
    strong = [r["strong"] for r in fitted["results"]]
    assert strong == sorted(strong, reverse=True)  # yang di bawah 90% tidak pernah naik ke atas
    near = [r["score"] for r in fitted["results"] if not r["strong"]]
    assert near == sorted(near, reverse=True)  # "Hampir cocok" tetap urut menurut CV
    top = fitted["results"][0]
    assert top["job"]["work_mode"] == "remote" and "Remote" in top["fit"]["reasons"][0]


async def test_same_cv_different_people(running):
    other = await Client(running.app).login()
    await answer(running, top="pay")
    await answer(other, top="balance", trade="balance")
    mine, theirs = await running.to_results(), await other.to_results()
    assert order(mine) != order(theirs)
    pay = [r["job"]["salary_max"] for r in mine["results"] if r["strong"]]
    assert pay[0] == max(pay)


async def test_waiting_results_follow_new_answers_and_switch(running):
    s = await running.to_results()
    before = order(s)
    await answer(running, **REMOTE)
    assert order(await running.session(s["id"])) != before
    await running.call("PUT", "/preferences", json={"enabled": False})
    off = await running.session(s["id"])
    assert order(off) == before and all(r["fit"] is None for r in off["results"])
    # Saat dimatikan, tidak ada yang dipelajari.
    await running.resume(s["id"], "select_jobs", {"job_ids": before[:2]})
    assert (await running.call("GET", "/preferences"))["signals"] == []


async def test_learns_from_choices_once(running):
    s = await running.to_results()
    remote = [r["job"]["id"] for r in s["results"] if r["strong"] and r["job"]["work_mode"] == "remote"]
    assert remote
    await running.resume(s["id"], "select_jobs", {"job_ids": remote})
    prefs = await running.call("GET", "/preferences")
    assert len(prefs["signals"]) == 1 and prefs["active"]
    assert next(w for w in prefs["weights"] if w["key"] == "balance")["shift"] > 0
    # Pengguna bisa menghapus pelajaran itu, dan orang lain tidak.
    other = await Client(running.app).login()
    path = f"/preferences/signals/{prefs['signals'][0]['id']}"
    await other.call("DELETE", path, 404)
    after = await running.call("DELETE", path)
    assert after["signals"] == [] and not after["active"]


async def test_choosing_everything_teaches_nothing(running):
    s = await running.to_results()
    ids = [r["job"]["id"] for r in personal.shown(s["results"])]
    await running.resume(s["id"], "select_jobs", {"job_ids": ids})
    assert (await running.call("GET", "/preferences"))["signals"] == []


async def test_behavior_never_beats_direct_answer():
    prefs = {"enabled": True, "answers": {"top": "pay"},
             "signals": [signal(balance=0.15, pay=-0.15) for _ in range(50)]}
    w = personal.weights(prefs)
    assert max(w, key=lambda k: w[k]["share"]) == "pay" and w["pay"]["shift"] == 0
    assert w["balance"]["shift"] == personal.MAX_SHIFT
    one = personal.weights({**prefs, "answers": None, "signals": [signal(balance=0.15)]})
    assert one["balance"]["share"] - one["pay"]["share"] < 0.05


async def test_unknown_data_is_left_out():
    result = {"job": {"id": "a", "title": "Analis", "company": "PT Tidak Dikenal", "city": "Jakarta", "region": "Jakarta",
                      "work_mode": "", "salary_min": None, "salary_max": None, "skills": [], "description": ""},
              "score": 95, "strong": True}
    prefs = {"enabled": True, "answers": {"top": "pay"}, "signals": []}
    [r] = personal.personalize([result], {}, {"city": "Jakarta"}, prefs)
    assert r["fit"]["score"] is None  # hanya lokasi yang diketahui, jadi tidak ada angka yang dikarang
    assert {p["label"] for p in r["fit"]["parts"] if p["value"] is None} >= {"Gaji", "Keseimbangan hidup"}


async def test_letter_tone_and_editing(running):
    await answer(running, tone="warm")
    s = await running.to_drafts(2)
    first = s["applications"][0]
    assert "Halo Bapak/Ibu," in first["body"] and "Salam hangat" in first["body"]
    short = " ".join(first["body"].split()[:12])
    await running.call("PATCH", f"/applications/{first['id']}", json={"subject": "Lamaran", "body": short})
    prefs = await running.call("GET", "/preferences")
    assert prefs["tone"] == {"value": "warm", "source": "answer"}  # jawaban tetap menang
    prefs = await answer(running)
    assert prefs["tone"] == {"value": "brief", "source": "behavior"}
    core = running.app.state.core
    user_id = core.db.one("SELECT user_id FROM sessions WHERE id=?", s["id"])["user_id"]
    assert personal.letter_style(personal.load(core.db, user_id)) == {"tone": "brief", "samples": [short]}


async def test_reset_and_validation(running):
    await answer(running, **REMOTE, industries=["Keuangan"])
    await running.call("PUT", "/preferences", 422, json={"answers": {"industries": ["Bukan bidang"]}})
    await running.call("PUT", "/preferences", 422, json={"answers": {"top": "uang"}})
    cleared = await running.call("DELETE", "/preferences")
    assert cleared["answers"] is None and not cleared["active"]
    await answer(running, **REMOTE)
    await running.call("DELETE", "/me")
    assert running.app.state.core.db.all("SELECT * FROM preferences") == []


async def test_free_flag_opens_everything(tmp_path):
    app = create_app(settings(tmp_path, all_features_free=True), watch_inbox=False)
    async with app.router.lifespan_context(app):
        client = await Client(app).login()
        assert (await client.call("GET", "/me"))["all_free"]
        s = await client.to_results()
        ids = [r["job"]["id"] for r in s["results"][:7]]
        sim = await client.call("POST", "/simulations", json={"session_id": s["id"], "job_ids": ids[:2]})
        await client.call("POST", f"/simulations/{sim['id']}/story", json={"job_id": ids[0]})
        await client.call("POST", f"/simulations/{sim['id']}/choose", json={"chapter": 0, "choice": 0})
        notes = [x["note"] for x in (await client.call("GET", "/preferences"))["signals"]]
        assert any("simulator" in n for n in notes)
        await client.resume(s["id"], "select_jobs", {"job_ids": ids})
        s = await client.session(s["id"])
        assert s["step"] == "approve" and len(s["applications"]) == 7


async def test_onboarding_saves_each_answer_and_ends_once(running):
    new = await running.call("GET", "/preferences")
    assert new["onboarded"] is False and new["answers"] is None
    # Tiap jawaban langsung masuk profil, tetapi sesi belum selesai sehingga bisa dilanjutkan.
    halfway = await answer(running, top="growth")
    assert halfway["answers"]["top"] == "growth" and halfway["onboarded"] is False
    done = await running.call("PUT", "/preferences", json={"onboarded": True})
    assert done["onboarded"] and done["answers"]["top"] == "growth" and done["enabled"]
    # Menghapus jawaban tidak memunculkan sesi perkenalan lagi.
    reset = await running.call("DELETE", "/preferences")
    assert reset["answers"] is None and reset["onboarded"]


async def test_onboarding_can_be_skipped_and_old_users_are_not_asked(running):
    skipped = await running.call("PUT", "/preferences", json={"onboarded": True})
    assert skipped["onboarded"] and skipped["answers"] is None and not skipped["active"]
    db = running.app.state.core.db
    old = await Client(running.app).login()
    await answer(old, **REMOTE)
    uid = db.one("SELECT user_id FROM preferences ORDER BY created DESC LIMIT 1")["user_id"]
    db.execute("UPDATE preferences SET data=? WHERE user_id=?",
               db.encode("data", {"enabled": True, "answers": REMOTE}), uid)
    assert (await old.call("GET", "/preferences"))["onboarded"]
