"""Merangkai layanan nyata atau simulasi sesuai konfigurasi, plus saluran event."""
import asyncio
import time
from collections import defaultdict

from .config import Settings
from .db import Database
from .services.ai import AI, GeminiAI, SimulatedAI
from .services.boards import JobBoards
from .services.email import GmailEmail, SimulatedEmail
from .services.jobs import JoobleJobs, SampleJobs
from .services.notify import Push, WhatsApp
from .services.payment import Payments


class Core:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.db = Database(settings.var_dir / "app.db")
        self.ai: AI = (GeminiAI(settings.gemini_api_key, settings.gemini_models, settings.gemini_embed_model)
                       if settings.gemini_api_key else SimulatedAI())
        self.jobs = (SampleJobs() if settings.job_source == "sample" else
                     JobBoards(settings, extra=JoobleJobs(settings) if settings.jooble_api_key else None))
        self.gmail = GmailEmail(settings, self.db)
        self.outbox = SimulatedEmail(settings)
        self.whatsapp = WhatsApp(settings, self.db)
        self.push = Push(settings, self.db)
        self.payments = Payments(settings, self.db)
        self._listeners: dict[str, set[asyncio.Event]] = defaultdict(set)

    def email_for(self, user_id: str):
        """Gmail dipakai hanya bila siap dan pengguna sudah menyambungkannya."""
        return self.gmail if self.settings.gmail_ready and self.gmail.account(user_id) else self.outbox

    def documents(self, session_id: str) -> list[dict]:
        rows = self.db.all("SELECT * FROM documents WHERE session_id=? ORDER BY created", session_id)
        return [{**r, "data": (self.settings.var_dir / "uploads" / r["path"]).read_bytes()} for r in rows]

    # ---- Event realtime ----
    def emit(self, user_id: str, type_: str, session_id: str = "", **payload) -> None:
        self.db.insert("events", user_id=user_id, session_id=session_id, type=type_, payload=payload,
                       created=time.time())
        for listener in self._listeners[user_id]:
            listener.set()

    def listen(self, user_id: str) -> asyncio.Event:
        event = asyncio.Event()
        self._listeners[user_id].add(event)
        return event

    def unlisten(self, user_id: str, event: asyncio.Event) -> None:
        self._listeners[user_id].discard(event)
