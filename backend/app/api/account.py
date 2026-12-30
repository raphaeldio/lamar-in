import asyncio
import json
import secrets
import shutil

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse, StreamingResponse

from .. import personal
from ..db import new_id
from ..schemas import DemoLogin, PreferenceUpdate, PushSubscription, SettingsUpdate
from ..services.notify import allowed_push_endpoint
from .deps import CoreDep, RunnerDep, UserDep, hash_token

router = APIRouter()


@router.post("/auth/demo")
def demo_login(body: DemoLogin, core: CoreDep):
    token = secrets.token_urlsafe(32)
    core.db.insert("users", id=new_id(), token_hash=hash_token(token), name=body.name)
    return {"token": token}


@router.get("/me")
def me(user: UserDep, core: CoreDep):
    s = core.settings
    account = core.gmail.account(user["id"])
    return {
        "name": user["name"], "phone": user["phone"], "wa_opt_in": bool(user["wa_opt_in"]),
        "gmail": account["email"] if account else None,
        "limits": {"free_apply": s.free_apply_limit, "threshold": s.match_threshold}, "prices": s.prices,
        "all_free": s.all_features_free,
        "push_key": core.push.public_key, "demo_redirect": s.demo_mode,
        # True berarti layanan nyata; False ditampilkan sebagai "Simulasi" di aplikasi.
        "live": {"ai": core.ai.live, "jobs": core.jobs.live, "gmail": s.gmail_ready,
                 "whatsapp": core.whatsapp.live, "payment": core.payments.live},
    }


@router.patch("/me")
def update_me(body: SettingsUpdate, user: UserDep, core: CoreDep):
    changes = body.model_dump(exclude_none=True)
    if "phone" in changes and changes["phone"].startswith("0"):
        changes["phone"] = "62" + changes["phone"][1:]
    if "wa_opt_in" in changes:
        changes["wa_opt_in"] = int(changes["wa_opt_in"])
    if changes:
        core.db.update("users", user["id"], **changes)
    return {"ok": True}


@router.delete("/me")
async def delete_me(user: UserDep, core: CoreDep, runner: RunnerDep):
    await runner.forget_user(user["id"])
    await core.gmail.disconnect(user["id"])
    core.db.delete_user(user["id"])
    await asyncio.to_thread(shutil.rmtree, core.settings.var_dir / "uploads" / user["id"], True)
    return {"ok": True}


# ---- Profil Karier Pribadi ----
def preferences_view(core, user_id: str) -> dict:
    prefs = personal.load(core.db, user_id)
    style, source = personal.tone(prefs)
    return {
        "enabled": prefs["enabled"], "answers": prefs["answers"], "onboarded": prefs["onboarded"],
        "active": personal.active(prefs),
        "weights": [{"key": k, "label": personal.DIMENSIONS[k], "share": round(100 * w["share"]),
                     "answered": w["answered"], "shift": w["shift"]}
                    for k, w in sorted(personal.weights(prefs).items(), key=lambda p: -p[1]["share"])],
        "signals": [{k: s[k] for k in ("id", "note", "created")} for s in prefs["signals"]],
        "tone": {"value": style, "source": source}, "industries": list(personal.INDUSTRIES),
    }


def preferences_changed(core, user_id: str) -> dict:
    personal.refresh_waiting(core.db, user_id)
    return preferences_view(core, user_id)


@router.get("/preferences")
def get_preferences(user: UserDep, core: CoreDep):
    return preferences_view(core, user["id"])


@router.put("/preferences")
def update_preferences(body: PreferenceUpdate, user: UserDep, core: CoreDep):
    if body.answers and not set(body.answers.industries) <= set(personal.INDUSTRIES):
        raise HTTPException(422, "Bidang tidak dikenali.")
    personal.save(core.db, user["id"], **body.model_dump(exclude_none=True))
    return preferences_changed(core, user["id"])


@router.delete("/preferences")
def forget_preferences(user: UserDep, core: CoreDep):
    """Menghapus jawaban dan semua pelajaran. Pilihan mati atau hidup tetap dihormati."""
    personal.save(core.db, user["id"], answers=None)
    core.db.execute("DELETE FROM signals WHERE user_id=?", user["id"])
    return preferences_changed(core, user["id"])


@router.delete("/preferences/signals/{signal_id}")
def forget_signal(signal_id: str, user: UserDep, core: CoreDep):
    if not core.db.execute("DELETE FROM signals WHERE id=? AND user_id=?", signal_id, user["id"]):
        raise HTTPException(404, "Data tidak ditemukan.")
    return preferences_changed(core, user["id"])


# ---- Gmail ----
@router.post("/gmail/connect")
def gmail_connect(user: UserDep, core: CoreDep):
    if not core.settings.gmail_ready:
        raise HTTPException(409, "Gmail belum dikonfigurasi di server. Lamaran memakai mode simulasi.")
    return {"url": core.gmail.connect_url(user["id"])}


@router.get("/gmail/callback")
async def gmail_callback(core: CoreDep, state: str = "", code: str = ""):
    ok = bool(state and code) and await core.gmail.finish(state, code)
    return RedirectResponse(f"{core.settings.frontend_url}/pengaturan?gmail={'ok' if ok else 'gagal'}", 303)


@router.delete("/gmail")
async def gmail_disconnect(user: UserDep, core: CoreDep):
    await core.gmail.disconnect(user["id"])
    return {"ok": True}


# ---- Notifikasi ----
@router.post("/push")
def push_subscribe(body: PushSubscription, user: UserDep, core: CoreDep):
    if not allowed_push_endpoint(body.endpoint):
        raise HTTPException(422, "Layanan notifikasi browser ini tidak didukung.")
    core.db.execute("INSERT OR REPLACE INTO push_subs(endpoint, user_id, data) VALUES(?,?,?)",
                    body.endpoint, user["id"], json.dumps(body.model_dump()))
    return {"ok": True}


@router.get("/whatsapp")
def whatsapp_messages(user: UserDep, core: CoreDep):
    return core.db.all("SELECT id, body, status, created FROM wa_messages WHERE user_id=? ORDER BY created DESC LIMIT 20",
                       user["id"])


@router.get("/notifications")
def notifications(user: UserDep, core: CoreDep):
    return core.db.all("SELECT id, payload, created FROM events WHERE user_id=? AND type='notification' "
                       "ORDER BY id DESC LIMIT 20", user["id"])


@router.get("/events")
async def events(request: Request, user: UserDep, core: CoreDep, after: int | None = None):
    """SSE. Klien mengirim id terakhir supaya event saat koneksi putus tidak hilang."""
    if after is None:
        row = core.db.one("SELECT MAX(id) AS last FROM events WHERE user_id=?", user["id"])
        after = row["last"] or 0

    async def stream(last: int):
        signal = core.listen(user["id"])
        try:
            yield f"id: {last}\nevent: ready\ndata: {{}}\n\n"
            while not await request.is_disconnected():
                signal.clear()
                for e in core.db.all("SELECT * FROM events WHERE user_id=? AND id>? ORDER BY id LIMIT 200",
                                     user["id"], last):
                    last = e["id"]
                    data = {"type": e["type"], "session_id": e["session_id"], **e["payload"]}
                    yield f"id: {last}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
                try:
                    await asyncio.wait_for(signal.wait(), 15)
                except TimeoutError:
                    yield ": tetap tersambung\n\n"
        finally:
            core.unlisten(user["id"], signal)

    return StreamingResponse(stream(after), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
