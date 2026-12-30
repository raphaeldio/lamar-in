"""Pemantau balasan. Graph ini hanya membaca dan memberi tahu; tidak punya jalur untuk mengirim email."""
import logging
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from ..core import Core
from ..db import new_id
from .career import announce

log = logging.getLogger(__name__)
# Status hanya bergerak maju: konfirmasi yang datang terlambat tidak menimpa undangan wawancara.
RANK = {"sent": 0, "received": 1, "test": 2, "interview": 3, "offer": 4, "rejected": 5}


class InboxState(TypedDict, total=False):
    user_id: str
    include_gmail: bool
    incoming: list[dict]
    fresh: list[dict]


def build_inbox_graph(core: Core):
    db = core.db

    async def fetch(state: InboxState):
        incoming = []
        apps = db.all("SELECT * FROM applications WHERE user_id=? AND sent_at IS NOT NULL AND thread_ref != ''",
                      state["user_id"])
        for app in apps:
            if app["provider"] == "gmail" and not state["include_gmail"]:
                continue
            provider = core.gmail if app["provider"] == "gmail" else core.outbox
            try:
                messages = await provider.fetch(state["user_id"], app)
            except Exception as exc:
                log.warning("Balasan gagal diambil: %s", type(exc).__name__)
                continue
            for m in messages:
                if not db.one("SELECT 1 AS ok FROM replies WHERE external_id=?", m.external_id):
                    incoming.append({"app": app, "external_id": m.external_id, "sender": m.sender,
                                     "subject": m.subject, "body": m.body})
        return {"incoming": incoming}

    async def classify(state: InboxState):
        fresh = []
        for m in state["incoming"]:
            try:
                reading = await core.ai.read_reply(m["app"]["job"], m["subject"], m["body"])
            except Exception as exc:  # dicoba lagi pada putaran berikutnya
                log.warning("Balasan gagal dibaca: %s", type(exc).__name__)
                continue
            fresh.append({**m, "category": reading.category, "summary": reading.summary[:300]})
        return {"fresh": fresh}

    async def update_status(state: InboxState):
        saved = []
        for m in state["fresh"]:
            app = m["app"]
            if not db.insert("replies", ignore=True, id=new_id(), application_id=app["id"], user_id=state["user_id"],
                             external_id=m["external_id"], sender=m["sender"], subject=m["subject"],
                             body=m["body"][:10_000], category=m["category"], summary=m["summary"]):
                continue
            current = db.one("SELECT status FROM applications WHERE id=?", app["id"])["status"]
            if RANK.get(m["category"], -1) > RANK.get(current, -1):
                db.update("applications", app["id"], status=m["category"])
            core.emit(state["user_id"], "reply", app["session_id"], application_id=app["id"], category=m["category"])
            saved.append(m)
        return {"fresh": saved}

    async def notify(state: InboxState):
        """Beberapa balasan dalam satu putaran digabung menjadi satu ringkasan."""
        items = state["fresh"]
        title = items[0]["app"]["job"]["company"] + " membalas" if len(items) == 1 else f"{len(items)} balasan baru"
        shown = [f"- {m['app']['job']['title']}: {m['summary']}" for m in items[:5]]
        if len(items) > 5:
            shown.append(f"- dan {len(items) - 5} lainnya")
        await announce(core, state["user_id"], title, items[0]["summary"] if len(items) == 1 else "\n".join(shown))
        return {}

    g = StateGraph(InboxState)
    for node in (fetch, classify, update_status, notify):
        g.add_node(node.__name__, node)
    g.add_edge(START, "fetch")
    g.add_conditional_edges("fetch", lambda s: "classify" if s["incoming"] else END, ["classify", END])
    g.add_edge("classify", "update_status")
    g.add_conditional_edges("update_status", lambda s: "notify" if s["fresh"] else END, ["notify", END])
    g.add_edge("notify", END)
    return g.compile()
