"""Orchestrator utama: dokumen -> profil -> lowongan -> pilihan -> draf -> persetujuan -> kirim."""
import asyncio
import time
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from .. import personal
from ..core import Core
from ..db import new_id
from ..letter import compose
from ..matching import build_results, default_picks, is_own
from ..schemas import JobQuery, Profile
from ..services.ai import UserError
from ..services.email import SendRejected, SendUncertain

LABELS = {
    "parse_documents": "Membaca dokumen", "search_jobs": "Mencari lowongan", "score_jobs": "Menilai kecocokan",
    "personalize": "Menyesuaikan dengan Anda",
    "draft_applications": "Menulis lamaran", "send_applications": "Mengirim lamaran", "notify": "Merangkum hasil",
}


class CareerState(TypedDict, total=False):
    user_id: str
    session_id: str
    profile: dict
    query: dict
    candidates: list[dict]
    own: list[dict]
    selected: list[str]
    approved: list[str]


def build_career_graph(core: Core, checkpointer):
    db = core.db

    def progress(state: CareerState, node: str, detail: str = "") -> None:
        db.update("sessions", state["session_id"], step=node)
        core.emit(state["user_id"], "progress", state["session_id"], node=node, label=LABELS[node], detail=detail)

    def results_of(state: CareerState) -> list[dict]:
        return db.one("SELECT results FROM sessions WHERE id=?", state["session_id"])["results"] or []

    def pick_limit(state: CareerState) -> int | None:
        paid = core.payments.entitled(state["user_id"], state["session_id"], "apply_all")
        return None if paid else core.settings.free_apply_limit

    async def parse_documents(state: CareerState):
        # Pencarian baru dengan CV yang sama membawa profil yang sudah diperiksa pengguna.
        if known := db.one("SELECT profile FROM sessions WHERE id=?", state["session_id"])["profile"]:
            return {"profile": known}
        files = core.documents(state["session_id"])
        progress(state, "parse_documents", f"{len(files)} dokumen")
        profile = (await core.ai.extract_profile(files)).model_dump()
        db.update("sessions", state["session_id"], profile=profile)
        return {"profile": profile}

    async def confirm_profile(state: CareerState) -> Command[Literal["parse_documents", "search_jobs"]]:
        answer = interrupt({"type": "confirm_profile"})
        if answer["action"] == "reread":
            db.update("sessions", state["session_id"], profile=None)
            return Command(goto="parse_documents")
        db.update("sessions", state["session_id"], profile=answer["profile"], query=answer["query"])
        return Command(goto="search_jobs", update={"profile": answer["profile"], "query": answer["query"]})

    async def search_jobs(state: CareerState):
        progress(state, "search_jobs", state["query"]["title"])
        profile, query = Profile(**state["profile"]), JobQuery(**state["query"])
        found = await core.jobs.search(query)
        picked = await core.ai.shortlist(profile, query, found) if found else []
        # Lowongan yang ditempel pengguna selalu ikut dinilai, tanpa melewati penyaringan.
        return {"candidates": picked + state.get("own", [])}

    async def score_jobs(state: CareerState):
        jobs = state["candidates"]
        progress(state, "score_jobs", f"{len(jobs)} lowongan")
        scores = (await core.ai.score(Profile(**state["profile"]), JobQuery(**state["query"]), jobs)) if jobs else []
        db.update("sessions", state["session_id"],
                  results=build_results(jobs, scores, core.settings.match_threshold))
        return {"candidates": []}

    async def personalize(state: CareerState):
        """Mengurutkan hasil menurut prioritas pengguna. Skor kecocokan CV tidak disentuh."""
        prefs = personal.load(db, state["user_id"])
        if personal.active(prefs):
            progress(state, "personalize")
        db.update("sessions", state["session_id"],
                  results=personal.personalize(results_of(state), state["profile"], state["query"], prefs))
        return {}

    async def select_jobs(state: CareerState) -> Command[Literal["search_jobs", "check_entitlement"]]:
        answer = interrupt({"type": "select_jobs"})
        if answer["action"] == "search":
            own = [r["job"] for r in results_of(state) if is_own(r)]
            db.update("sessions", state["session_id"], query=answer["query"], results=None)
            return Command(goto="search_jobs", update={"query": answer["query"], "own": own})
        # Yang dipilih dibandingkan dengan yang terlihat tetapi dilewati. Centang bawaan bukan keputusan pengguna.
        # Lowongan yang ditempel sendiri juga bukan pilihan di antara hasil pencarian.
        every = results_of(state)
        results = [r for r in every if not is_own(r)]
        found = set(answer["job_ids"]) - {r["job"]["id"] for r in every if is_own(r)}
        if found != set(default_picks(results, pick_limit(state))):
            personal.learn_choice(db, state["user_id"], f"{state['session_id']}-pick", "Dari lowongan yang Anda pilih",
                                  [r["job"] for r in personal.shown(results)], found,
                                  state["profile"], state["query"])
        return Command(goto="check_entitlement", update={"selected": answer["job_ids"]})

    async def check_entitlement(state: CareerState) -> Command[
            Literal["draft_applications", "select_jobs", "check_entitlement"]]:
        limit = pick_limit(state)
        if limit is None or len(state["selected"]) <= limit:
            return Command(goto="draft_applications")
        answer = interrupt({"type": "paywall", "count": len(state["selected"])})
        return Command(goto="check_entitlement" if answer["action"] == "paid" else "select_jobs")

    async def draft_applications(state: CareerState):
        profile = Profile(**state["profile"])
        chosen = [r for r in results_of(state) if r["job"]["id"] in set(state["selected"])]
        existing = {a["job_id"] for a in db.all("SELECT job_id FROM applications WHERE session_id=?", state["session_id"])}
        todo = [r for r in chosen if r["job"]["id"] not in existing]
        done = len(chosen) - len(todo)
        progress(state, "draft_applications", f"{done} dari {len(chosen)}")

        documents = db.all("SELECT kind, filename FROM documents WHERE session_id=? ORDER BY created",
                           state["session_id"])
        style = personal.letter_style(personal.load(db, state["user_id"]))

        async def write(result: dict) -> None:
            nonlocal done
            parts = await core.ai.draft(profile, result["job"], style)
            draft = compose(profile, result["job"], parts, documents, style["tone"])
            db.insert("applications", ignore=True, id=new_id(), user_id=state["user_id"],
                      session_id=state["session_id"], job_id=result["job"]["id"], job=result["job"],
                      score=result["score"], subject=draft.subject[:200], body=draft.body[:8000], status="draft")
            done += 1
            progress(state, "draft_applications", f"{done} dari {len(chosen)}")

        # Draf yang berhasil tersimpan, jadi percobaan ulang hanya mengerjakan sisanya.
        failures = [e for e in await asyncio.gather(*map(write, todo), return_exceptions=True) if e]
        if failures:
            raise next((e for e in failures if isinstance(e, UserError)), failures[0])
        return {}

    async def approve(state: CareerState):
        answer = interrupt({"type": "approve"})
        apps = db.all("SELECT id, job FROM applications WHERE session_id=? AND status='draft'", state["session_id"])
        personal.learn_choice(db, state["user_id"], f"{state['session_id']}-send", "Dari lamaran yang Anda setujui",
                              [a["job"] for a in apps],
                              {a["job"]["id"] for a in apps if a["id"] in set(answer["application_ids"])},
                              state["profile"], state["query"])
        return {"approved": answer["application_ids"]}

    async def send_applications(state: CareerState):
        """Satu-satunya node yang mengirim, dan hanya berjalan setelah persetujuan."""
        approved = set(state["approved"])
        apps = db.all("SELECT * FROM applications WHERE session_id=? ORDER BY score DESC", state["session_id"])
        attachments = core.documents(state["session_id"])
        provider = core.email_for(state["user_id"])
        sent = 0
        progress(state, "send_applications", f"0 dari {len(approved)}")
        for app in apps:
            if app["id"] not in approved:
                db.execute("UPDATE applications SET status='skipped' WHERE id=? AND status='draft'", app["id"])
                continue
            # Klaim atomik: baris yang sudah diproses tidak pernah dikirim dua kali.
            if not db.execute("UPDATE applications SET status='sending' WHERE id=? AND status='draft'", app["id"]):
                continue
            if not app["job"].get("email"):
                db.update("applications", app["id"], status="manual", note="Lamar lewat situs perusahaan.")
            else:
                try:
                    result = await provider.send(state["user_id"], app, attachments)
                    db.update("applications", app["id"], status="sent", provider=result.provider,
                              message_ref=result.message_ref, thread_ref=result.thread_ref, note=result.note,
                              sent_at=time.time())
                except SendUncertain as exc:
                    db.update("applications", app["id"], status="unknown", provider=provider.name, note=str(exc))
                except SendRejected as exc:
                    db.update("applications", app["id"], status="failed", provider=provider.name, note=str(exc))
                except Exception:
                    db.update("applications", app["id"], status="unknown", provider=provider.name,
                              note="Terjadi gangguan saat mengirim. Periksa kotak terkirim Anda.")
            sent += 1
            progress(state, "send_applications", f"{sent} dari {len(approved)}")
        return {}

    async def notify(state: CareerState):
        progress(state, "notify")
        rows = db.all("SELECT status, COUNT(*) AS n FROM applications WHERE session_id=? GROUP BY status",
                      state["session_id"])
        n = {r["status"]: r["n"] for r in rows}
        parts = [f"{n.get('sent', 0)} lamaran terkirim"]
        for status, text in (("manual", "perlu Anda kirim lewat situs"), ("failed", "gagal"), ("unknown", "perlu dicek")):
            if n.get(status):
                parts.append(f"{n[status]} {text}")
        await announce(core, state["user_id"], "Lamaran selesai diproses", ", ".join(parts) + ".", state["session_id"])
        return {}

    g = StateGraph(CareerState)
    for node in (parse_documents, confirm_profile, search_jobs, score_jobs, personalize, select_jobs, check_entitlement,
                 draft_applications, approve, send_applications, notify):
        g.add_node(node.__name__, node)
    g.add_edge(START, "parse_documents")
    g.add_edge("parse_documents", "confirm_profile")
    g.add_edge("search_jobs", "score_jobs")
    g.add_edge("score_jobs", "personalize")
    g.add_edge("personalize", "select_jobs")
    g.add_edge("draft_applications", "approve")
    g.add_edge("approve", "send_applications")
    g.add_edge("send_applications", "notify")
    g.add_edge("notify", END)
    return g.compile(checkpointer=checkpointer)


async def announce(core: Core, user_id: str, title: str, body: str, session_id: str = "") -> None:
    """Satu pesan ke semua saluran: aplikasi, web push, dan WhatsApp."""
    core.emit(user_id, "notification", session_id, title=title, body=body)
    user = core.db.one("SELECT * FROM users WHERE id=?", user_id)
    if user:
        await asyncio.gather(core.push.send(user_id, title, body), core.whatsapp.send(user, f"*{title}*\n{body}"))
