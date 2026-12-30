import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from .api import account, paid, sessions
from .config import ROOT, Settings, get_settings
from .core import Core
from .runner import Runner
from .services.ai import UserError

DIST = ROOT.parent / "frontend" / "dist"


def create_app(settings: Settings | None = None, watch_inbox: bool = True) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=logging.INFO)
    # httpx mencatat URL lengkap, dan URL Jooble memuat kunci API.
    logging.getLogger("httpx").setLevel(logging.WARNING)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        settings.var_dir.mkdir(parents=True, exist_ok=True)
        async with AsyncSqliteSaver.from_conn_string(str(settings.var_dir / "checkpoints.db")) as saver:
            core = Core(settings)
            runner = Runner(core, saver)
            runner.recover()
            app.state.core, app.state.runner = core, runner
            if watch_inbox:
                runner.start_inbox()
            yield
            await runner.stop()
            core.db.close()

    app = FastAPI(title="Lamarin API", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=[settings.frontend_url], allow_methods=["*"],
                       allow_headers=["Authorization", "Content-Type"])

    @app.exception_handler(UserError)
    async def user_error(_: Request, exc: UserError):
        return JSONResponse({"detail": str(exc)}, 503)

    for module in (account, sessions, paid):
        app.include_router(module.router, prefix="/api")

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str):
        """Menyajikan hasil build PWA dari origin yang sama."""
        if path.startswith("api/") or not DIST.is_dir():
            raise HTTPException(404, "Tidak ditemukan.")
        root = DIST.resolve()
        for candidate in (path, f"{path}.html", f"{path}/index.html"):
            file = (root / candidate.lstrip("/")).resolve()
            if file.is_relative_to(root) and file.is_file():
                fresh = file.name == "sw.js" or file.suffix == ".html"
                return FileResponse(file, headers={"Cache-Control": "no-cache"} if fresh else None)
        return FileResponse(root / "+not-found.html", 404)

    return app


app = create_app()
