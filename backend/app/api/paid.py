"""Pembayaran dan simulator."""
from fastapi import APIRouter, HTTPException
from langgraph.types import Command

from .. import personal
from ..db import new_id
from ..graphs.simulator import outlook_of
from ..schemas import (Common, PaymentCreate, Scenario, SimulationCreate, SimulationProject, StoryChoose, StoryStart)
from ..services.ai import UserError
from ..services.jobs import CITIES
from ..simulation import default_scenario, project
from .deps import CoreDep, RunnerDep, UserDep, owned

router = APIRouter()


def payment_view(p: dict) -> dict:
    return {k: p[k] for k in ("id", "session_id", "product", "amount", "status", "provider", "redirect_url")}


@router.post("/payments")
async def create_payment(body: PaymentCreate, user: UserDep, core: CoreDep):
    owned(core, "sessions", body.session_id, user)
    features = ["apply_all", "simulator"] if body.product == "bundle" else [body.product]
    if all(core.payments.entitled(user["id"], body.session_id, f) for f in features):
        raise HTTPException(409, "Fitur ini sudah aktif untuk pencarian ini.")
    return payment_view(await core.payments.create(user["id"], body.session_id, body.product))


@router.get("/payments/{pid}")
async def get_payment(pid: str, user: UserDep, core: CoreDep):
    return payment_view(await core.payments.refresh(owned(core, "payments", pid, user)))


@router.post("/payments/{pid}/simulate")
def simulate_payment(pid: str, user: UserDep, core: CoreDep):
    payment = owned(core, "payments", pid, user)
    if payment["provider"] != "simulasi" or core.payments.live:
        raise HTTPException(409, "Pembayaran ini harus diselesaikan di halaman Midtrans.")
    core.db.update("payments", pid, status="paid")
    return payment_view(owned(core, "payments", pid, user))


# ---- Simulator ----
def need_simulator(core, user: dict, session_id: str) -> None:
    if not core.payments.entitled(user["id"], session_id, "simulator"):
        raise HTTPException(402, "Simulator kehidupan adalah fitur berbayar.")


def view(core, sim: dict) -> dict:
    session = core.db.one("SELECT results FROM sessions WHERE id=?", sim["session_id"])
    ids = {s["job_id"] for s in sim["scenarios"]}
    common = Common(**sim["common"])
    projections = [project(Scenario(**s), common) for s in sim["scenarios"]]
    story = sim["story"]
    return {
        "id": sim["id"], "session_id": sim["session_id"], "scenarios": sim["scenarios"], "common": sim["common"],
        "jobs": [r["job"] for r in session["results"] or [] if r["job"]["id"] in ids],
        "projections": projections,
        "story": {k: story[k] for k in ("job_id", "chapters", "finished")} | {"outlook": outlook_of(sim)}
        if story else None,
    }


@router.post("/simulations")
def create_simulation(body: SimulationCreate, user: UserDep, core: CoreDep):
    session = owned(core, "sessions", body.session_id, user)
    need_simulator(core, user, session["id"])
    jobs = {r["job"]["id"]: r["job"] for r in session["results"] or []}
    ids = list(dict.fromkeys(body.job_ids))
    if not set(ids) <= set(jobs):
        raise HTTPException(422, "Pilih lowongan dari hasil pencarian.")
    home = (session["profile"] or {}).get("city", "")
    sim_id = new_id()
    core.db.insert("simulations", id=sim_id, user_id=user["id"], session_id=session["id"], common=Common().model_dump(),
                   scenarios=[default_scenario(jobs[i], CITIES, home).model_dump() for i in ids])
    return view(core, owned(core, "simulations", sim_id, user))


@router.get("/simulations/{sim_id}")
def get_simulation(sim_id: str, user: UserDep, core: CoreDep):
    return view(core, owned(core, "simulations", sim_id, user))


@router.put("/simulations/{sim_id}")
async def update_simulation(sim_id: str, body: SimulationProject, user: UserDep, core: CoreDep, runner: RunnerDep):
    async with runner.story_lock(sim_id):
        sim = owned(core, "simulations", sim_id, user)
        if [s.job_id for s in body.scenarios] != [s["job_id"] for s in sim["scenarios"]]:
            raise HTTPException(422, "Daftar lowongan simulasi tidak sesuai.")
        core.db.update("simulations", sim_id, scenarios=[s.model_dump() for s in body.scenarios],
                       common=body.common.model_dump())
        return view(core, owned(core, "simulations", sim_id, user))


async def advance(runner, thread: str, payload) -> None:
    try:
        await runner.run_story(thread, payload)
    except UserError as exc:
        raise HTTPException(503, str(exc)) from exc


@router.post("/simulations/{sim_id}/story")
async def start_story(sim_id: str, body: StoryStart, user: UserDep, core: CoreDep, runner: RunnerDep):
    async with runner.story_lock(sim_id):
        sim = owned(core, "simulations", sim_id, user)
        session = owned(core, "sessions", sim["session_id"], user)
        job = next((r["job"] for r in session["results"] or [] if r["job"]["id"] == body.job_id), None)
        if not job or body.job_id not in {s["job_id"] for s in sim["scenarios"]}:
            raise HTTPException(422, "Lowongan ini tidak ada dalam simulasi.")
        if sim["story"]:
            await runner.checkpointer.adelete_thread(sim["story"]["thread"])
        thread = f"story-{new_id()}"
        core.db.update("simulations", sim_id,
                       story={"thread": thread, "job_id": body.job_id, "chapters": [], "finished": False})
        await advance(runner, thread, {"simulation_id": sim_id, "job": job, "profile": session["profile"], "number": 1})
        return view(core, owned(core, "simulations", sim_id, user))


@router.post("/simulations/{sim_id}/choose")
async def choose(sim_id: str, body: StoryChoose, user: UserDep, core: CoreDep, runner: RunnerDep):
    async with runner.story_lock(sim_id):
        sim = owned(core, "simulations", sim_id, user)
        story = sim["story"]
        chapters = story["chapters"] if story else []
        current = len(chapters) - 1
        if current < 0 or story["finished"] or body.chapter != current:
            raise HTTPException(409, "Babak ini sudah lewat. Muat ulang untuk melihat cerita terbaru.")
        if chapters[current]["picked"] is not None:
            # Pilihan sudah tersimpan tetapi babak berikutnya gagal ditulis: lanjutkan dari checkpoint.
            await advance(runner, story["thread"], None)
        elif body.choice >= len(chapters[current]["choices"]):
            raise HTTPException(422, "Pilihan tidak tersedia.")
        else:
            await advance(runner, story["thread"], Command(resume=body.choice))
            personal.learn_story(core.db, user["id"], f"{story['thread']}-{current}", chapters[current], body.choice)
            personal.refresh_waiting(core.db, user["id"])
        return view(core, owned(core, "simulations", sim_id, user))
