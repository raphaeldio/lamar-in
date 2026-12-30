import hashlib
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request

from ..core import Core
from ..runner import Runner


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def get_core(request: Request) -> Core:
    return request.app.state.core


def get_runner(request: Request) -> Runner:
    return request.app.state.runner


CoreDep = Annotated[Core, Depends(get_core)]
RunnerDep = Annotated[Runner, Depends(get_runner)]


def current_user(core: CoreDep, authorization: Annotated[str, Header()] = "") -> dict:
    scheme, _, token = authorization.partition(" ")
    user = core.db.one("SELECT * FROM users WHERE token_hash=?", hash_token(token)) if scheme == "Bearer" else None
    if not user:
        raise HTTPException(401, "Sesi Anda berakhir. Muat ulang aplikasi.")
    return user


UserDep = Annotated[dict, Depends(current_user)]


def owned(core: Core, table: str, row_id: str, user: dict) -> dict:
    """Data milik orang lain dijawab 404, sama seperti data yang tidak ada."""
    row = core.db.one(f"SELECT * FROM {table} WHERE id=? AND user_id=?", row_id, user["id"])
    if not row:
        raise HTTPException(404, "Data tidak ditemukan.")
    return row
