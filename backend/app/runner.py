"""Menjalankan graph di latar belakang dan menyelaraskan statusnya ke tabel sessions."""
import asyncio
import logging
import time

from langgraph.types import Command

from .core import Core
from .graphs.career import build_career_graph
from .graphs.inbox import build_inbox_graph
from .graphs.simulator import build_simulator_graph
from .services.ai import UserError

log = logging.getLogger(__name__)
GENERIC_ERROR = "Ada gangguan di server. Pekerjaan Anda tersimpan; tekan Coba lagi untuk melanjutkan."


class Runner:
    def __init__(self, core: Core, checkpointer):
        self.core, self.checkpointer = core, checkpointer
        self.career = build_career_graph(core, checkpointer)
        self.simulator = build_simulator_graph(core, checkpointer)
        self.inbox = build_inbox_graph(core)
        self._tasks: dict[str, asyncio.Task] = {}
        self._story_locks: dict[str, asyncio.Lock] = {}
        self._inbox_task: asyncio.Task | None = None

    # ---- Siklus hidup ----
    def recover(self) -> None:
        """Setelah restart: pengiriman yang terputus ditandai, bukan diulang."""
        db = self.core.db
        db.execute("UPDATE applications SET status='unknown', note='Server berhenti saat mengirim. "
                   "Periksa kotak terkirim Anda.' WHERE status='sending'")
        db.execute("UPDATE sessions SET status='error', error=? WHERE status='running'", GENERIC_ERROR)

    def start_inbox(self) -> None:
        self._inbox_task = asyncio.create_task(self._inbox_loop())

    async def stop(self) -> None:
        tasks = [*self._tasks.values(), *([self._inbox_task] if self._inbox_task else [])]
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    # ---- Orchestrator utama ----
    @staticmethod
    def config(thread_id: str) -> dict:
        return {"configurable": {"thread_id": thread_id}}

    def claim(self, session_id: str, status: str, step: str | None = None) -> bool:
        """Pindah ke 'running' secara atomik. Klik ganda hanya menang sekali."""
        sql = "UPDATE sessions SET status='running', error=NULL WHERE id=? AND status=?"
        args = [session_id, status]
        if step:
            sql, args = sql + " AND step=?", [*args, step]
        return self.core.db.execute(sql, *args) == 1

    def launch(self, session: dict, payload) -> None:
        self.core.emit(session["user_id"], "session", session["id"], status="running")
        task = asyncio.create_task(self._run(session, payload))
        self._tasks[session["id"]] = task
        task.add_done_callback(
            lambda t: self._tasks.pop(session["id"], None) if self._tasks.get(session["id"]) is t else None)

    def begin(self, session: dict) -> None:
        self.launch(session, {"user_id": session["user_id"], "session_id": session["id"]})

    def resume(self, session: dict, value: dict) -> None:
        self.launch(session, Command(resume=value))

    async def retry(self, session: dict) -> None:
        state = await self.career.aget_state(self.config(session["id"]))
        if state.interrupts:
            self._finish(session, state)
        elif state.values:
            self.launch(session, None)
        else:
            self.begin(session)

    def _finish(self, session: dict, state) -> None:
        if state.interrupts:
            status, step = "waiting", state.interrupts[0].value["type"]
        else:
            status, step = "done", "done"
        self.core.db.update("sessions", session["id"], status=status, step=step)
        self.core.emit(session["user_id"], "session", session["id"], status=status, step=step)

    async def _run(self, session: dict, payload) -> None:
        config = self.config(session["id"])
        try:
            await self.career.ainvoke(payload, config)
            self._finish(session, await self.career.aget_state(config))
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            known = isinstance(exc, UserError)
            if not known:
                log.exception("Sesi gagal")
            message = str(exc) if known else GENERIC_ERROR
            self.core.db.update("sessions", session["id"], status="error", error=message)
            self.core.emit(session["user_id"], "session", session["id"], status="error")

    async def wait(self, session_id: str) -> None:
        """Dipakai pengujian untuk menunggu putaran selesai."""
        if task := self._tasks.get(session_id):
            await asyncio.gather(task, return_exceptions=True)

    async def forget_user(self, user_id: str) -> None:
        """Menghentikan pekerjaan dan menghapus checkpoint milik pengguna."""
        db = self.core.db
        sessions = [s["id"] for s in db.all("SELECT id FROM sessions WHERE user_id=?", user_id)]
        running = [self._tasks[s] for s in sessions if s in self._tasks]
        for t in running:
            t.cancel()
        await asyncio.gather(*running, return_exceptions=True)
        stories = [s["story"]["thread"] for s in db.all("SELECT story FROM simulations WHERE user_id=?", user_id)
                   if s["story"]]
        for thread in sessions + stories:
            await self.checkpointer.adelete_thread(thread)

    # ---- Cerita simulator ----
    def story_lock(self, simulation_id: str) -> asyncio.Lock:
        return self._story_locks.setdefault(simulation_id, asyncio.Lock())

    async def run_story(self, thread: str, payload) -> None:
        await self.simulator.ainvoke(payload, self.config(thread))

    # ---- Pemantau balasan ----
    async def check_inbox(self, user_id: str, include_gmail: bool = True) -> None:
        await self.inbox.ainvoke({"user_id": user_id, "include_gmail": include_gmail})

    async def _inbox_loop(self) -> None:
        last_gmail = 0.0
        while True:
            await asyncio.sleep(self.core.settings.inbox_interval)
            gmail_due = time.monotonic() - last_gmail >= self.core.settings.gmail_interval
            if gmail_due:
                last_gmail = time.monotonic()
            users = self.core.db.all("SELECT DISTINCT user_id FROM applications WHERE sent_at > ?",
                                     time.time() - 30 * 86400)
            for u in users:
                try:
                    await self.check_inbox(u["user_id"], gmail_due)
                except Exception:
                    log.exception("Pemeriksaan balasan gagal")
