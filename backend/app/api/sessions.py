from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Form, HTTPException, UploadFile
from pydantic import BaseModel, ValidationError

from .. import personal
from ..config import ROOT
from ..db import new_id
from ..schemas import ApplicationEdit, Approve, PaywallAnswer, ProfileConfirm, SelectJobs
from .deps import CoreDep, RunnerDep, UserDep, owned

router = APIRouter()
MAGIC = {"application/pdf": b"%PDF-", "image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff"}
SAMPLES = ROOT / "app" / "data" / "sample"


def view(core, session: dict) -> dict:
    sid, uid = session["id"], session["user_id"]
    return {
        "id": sid, "status": session["status"], "step": session["step"], "error": session["error"],
        "profile": session["profile"], "query": session["query"], "results": session["results"],
        "created": session["created"],
        "documents": core.db.all("SELECT id, kind, filename, mime, size FROM documents WHERE session_id=? ORDER BY created", sid),
        "applications": core.db.all(
            "SELECT id, job_id, job, score, subject, body, status, provider, note, sent_at FROM applications "
            "WHERE session_id=? ORDER BY score DESC, job_id", sid),
        "entitled": {k: core.payments.entitled(uid, sid, k) for k in ("apply_all", "simulator")},
    }


@router.post("/sessions")
def create_session(user: UserDep, core: CoreDep):
    sid = new_id()
    core.db.insert("sessions", id=sid, user_id=user["id"], status="collecting")
    return view(core, owned(core, "sessions", sid, user))


@router.get("/sessions")
def list_sessions(user: UserDep, core: CoreDep):
    return core.db.all(
        "SELECT s.id, s.status, s.step, s.query, s.created, "
        "(SELECT COUNT(*) FROM applications a WHERE a.session_id=s.id AND a.status NOT IN ('draft','skipped')) AS applied "
        "FROM sessions s WHERE user_id=? ORDER BY created DESC LIMIT 30", user["id"])


@router.get("/sessions/{sid}")
def get_session(sid: str, user: UserDep, core: CoreDep):
    return view(core, owned(core, "sessions", sid, user))


# ---- Dokumen ----
def editable(session: dict) -> None:
    unread = session["status"] == "error" and session["profile"] is None
    if session["status"] != "collecting" and not unread:
        raise HTTPException(409, "Dokumen tidak bisa diubah setelah dibaca. Mulai pencarian baru untuk menggantinya.")


def store(core, session: dict, kind: str, filename: str, data: bytes) -> None:
    mime = next((m for m, magic in MAGIC.items() if data.startswith(magic)), None)
    if not mime:
        raise HTTPException(415, "Berkas harus berupa PDF, JPG, atau PNG.")
    count = core.db.one("SELECT COUNT(*) AS n FROM documents WHERE session_id=?", session["id"])["n"]
    if count >= core.settings.max_documents:
        raise HTTPException(409, f"Maksimal {core.settings.max_documents} dokumen per pencarian.")
    doc_id = new_id()
    # Nama di disk dibuat server; nama asli hanya untuk tampilan dan lampiran.
    relative = f"{session['user_id']}/{doc_id}"
    path: Path = core.settings.var_dir / "uploads" / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    clean = "".join(c for c in Path(filename.replace("\\", "/")).name if c.isprintable() and c not in '"<>:|?*')[-120:]
    core.db.insert("documents", id=doc_id, user_id=session["user_id"], session_id=session["id"], kind=kind,
                   filename=clean or "dokumen", mime=mime, path=relative, size=len(data))


@router.post("/sessions/{sid}/documents")
async def upload(sid: str, file: UploadFile, kind: Annotated[Literal["cv", "certificate", "portfolio"], Form()],
                 user: UserDep, core: CoreDep):
    session = owned(core, "sessions", sid, user)
    editable(session)
    limit = core.settings.max_upload_bytes
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "Ukuran berkas maksimal 10 MB.")
    store(core, session, kind, file.filename or "dokumen", data)
    return view(core, session)


@router.post("/sessions/{sid}/sample")
def use_sample(sid: str, user: UserDep, core: CoreDep):
    session = owned(core, "sessions", sid, user)
    editable(session)
    present = {d["filename"] for d in core.db.all("SELECT filename FROM documents WHERE session_id=?", sid)}
    for path in sorted(SAMPLES.glob("*.pdf")):
        if path.name not in present:
            store(core, session, "cv" if path.name.startswith("CV") else "certificate", path.name, path.read_bytes())
    return view(core, session)


@router.delete("/sessions/{sid}/documents/{doc_id}")
def remove_document(sid: str, doc_id: str, user: UserDep, core: CoreDep):
    session = owned(core, "sessions", sid, user)
    editable(session)
    doc = owned(core, "documents", doc_id, user)
    if doc["session_id"] != sid:
        raise HTTPException(404, "Data tidak ditemukan.")
    core.db.execute("DELETE FROM documents WHERE id=?", doc_id)
    (core.settings.var_dir / "uploads" / doc["path"]).unlink(missing_ok=True)
    return view(core, session)


# ---- Menjalankan agent ----
@router.post("/sessions/{sid}/start", status_code=202)
async def start(sid: str, user: UserDep, core: CoreDep, runner: RunnerDep):
    session = owned(core, "sessions", sid, user)
    if not core.db.one("SELECT 1 AS ok FROM documents WHERE session_id=?", sid):
        raise HTTPException(422, "Unggah minimal satu dokumen.")
    if not runner.claim(sid, "collecting"):
        raise HTTPException(409, "Pencarian ini sudah berjalan.")
    runner.begin(session)
    return {"ok": True}


@router.post("/sessions/{sid}/retry", status_code=202)
async def retry(sid: str, user: UserDep, core: CoreDep, runner: RunnerDep):
    session = owned(core, "sessions", sid, user)
    if not core.db.one("SELECT 1 AS ok FROM documents WHERE session_id=?", sid):
        raise HTTPException(422, "Unggah minimal satu dokumen.")
    if not runner.claim(sid, "error"):
        raise HTTPException(409, "Tidak ada yang perlu diulang.")
    await runner.retry(session)
    return {"ok": True}


class Resume(BaseModel):
    step: Literal["confirm_profile", "select_jobs", "paywall", "approve"]
    value: dict


STEP_MODELS = {"confirm_profile": ProfileConfirm, "select_jobs": SelectJobs, "paywall": PaywallAnswer, "approve": Approve}


def check_answer(core, session: dict, step: str, raw: dict) -> dict:
    """Jawaban pengguna diperiksa terhadap data server sebelum masuk ke graph."""
    try:
        answer = STEP_MODELS[step](**raw)
    except (ValidationError, TypeError) as exc:
        raise HTTPException(422, "Isian belum lengkap atau tidak sesuai.") from exc
    if step == "select_jobs":
        if answer.action == "search" and not answer.query:
            raise HTTPException(422, "Isi pekerjaan yang dicari.")
        if answer.action == "select":
            known = {r["job"]["id"] for r in session["results"] or []}
            chosen = list(dict.fromkeys(answer.job_ids))
            if not chosen or not set(chosen) <= known:
                raise HTTPException(422, "Pilih minimal satu lowongan dari hasil pencarian.")
            answer.job_ids = chosen
    if step == "approve":
        known = {a["id"] for a in core.db.all("SELECT id FROM applications WHERE session_id=? AND status='draft'",
                                              session["id"])}
        if not set(answer.application_ids) <= known:
            raise HTTPException(422, "Ada lamaran yang tidak dikenali. Muat ulang halaman.")
    return answer.model_dump()


@router.post("/sessions/{sid}/resume", status_code=202)
async def resume(sid: str, body: Resume, user: UserDep, core: CoreDep, runner: RunnerDep):
    session = owned(core, "sessions", sid, user)
    value = check_answer(core, session, body.step, body.value)
    if not runner.claim(sid, "waiting", body.step):
        raise HTTPException(409, "Langkah ini sudah diproses. Muat ulang untuk melihat status terbaru.")
    runner.resume(session, value)
    return {"ok": True}


# ---- Lamaran ----
@router.patch("/applications/{aid}")
def edit_application(aid: str, body: ApplicationEdit, user: UserDep, core: CoreDep):
    app = owned(core, "applications", aid, user)
    session = owned(core, "sessions", app["session_id"], user)
    if session["step"] != "approve" or session["status"] != "waiting" or not core.db.execute(
            "UPDATE applications SET subject=?, body=? WHERE id=? AND status='draft'", body.subject, body.body, aid):
        raise HTTPException(409, "Lamaran ini sudah diproses dan tidak bisa diubah.")
    personal.learn_letter(core.db, user["id"], app, body.body)
    return {"ok": True}


@router.get("/applications")
def list_applications(user: UserDep, core: CoreDep):
    apps = core.db.all(
        "SELECT id, session_id, job, score, subject, body, status, provider, note, sent_at FROM applications "
        "WHERE user_id=? AND status NOT IN ('draft','skipped') ORDER BY created DESC", user["id"])
    replies = core.db.all("SELECT id, application_id, sender, subject, body, category, summary, created FROM replies "
                          "WHERE user_id=? ORDER BY created", user["id"])
    for a in apps:
        a["replies"] = [r for r in replies if r["application_id"] == a["id"]]
    return apps


@router.post("/applications/{aid}/done")
def mark_done(aid: str, user: UserDep, core: CoreDep):
    """Pengguna menyatakan sudah melamar sendiri lewat situs perusahaan."""
    owned(core, "applications", aid, user)
    if not core.db.execute("UPDATE applications SET status='sent', note='Anda kirim lewat situs perusahaan.' "
                           "WHERE id=? AND status='manual'", aid):
        raise HTTPException(409, "Lamaran ini tidak menunggu tindakan.")
    return {"ok": True}
