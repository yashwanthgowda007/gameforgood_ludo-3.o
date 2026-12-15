import logging
import sqlite3
from contextlib import asynccontextmanager
from threading import Lock
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .engine import Director
from .accounts import router
from .db import database_path, initialize, log_event
from .schemas import BoardState, Event

LOG = logging.getLogger(__name__)


def create_app(director=None, db_path=None):
    director = director if director is not None else Director()
    busy = Lock()

    @asynccontextmanager
    async def lifespan(app):
        initialize(app.state.db_path)
        try:
            director.load()
        except (RuntimeError, ValueError, OSError) as error:
            LOG.error("AI director unavailable: %s", error)
        yield

    app = FastAPI(title="Ludo 3.0 AI Director", lifespan=lifespan)
    app.state.db_path = db_path or database_path()
    origins = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1", "[::1]")
               for port in (5173, 4174)]
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "[::1]", "testserver"])
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PATCH"],
                       allow_headers=["Authorization", "Content-Type"], expose_headers=["X-Ludo-Device-Label"])
    app.include_router(router)

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        # This service is intended for loopback and same-origin local clients.
        origin = request.headers.get("origin")
        if origin and origin not in origins and origin != f"{request.url.scheme}://{request.url.netloc}":
            return Response(status_code=403)
        return await call_next(request)

    @app.get("/api/health")
    def health(response: Response):
        ready = director.device is not None
        if not ready:
            response.status_code = 503
        return {
            "status": "ready" if ready else "unavailable",
            "engine": "Intel OpenVINO",
            "device": director.device,
            "model_name": director.model_name,
            "available_devices": director.available_devices,
        }

    @app.post("/api/director/event", response_model=Event)
    def event(board: BoardState, response: Response, match_id: UUID | None = None):
        if director.device is None:
            raise HTTPException(503, "OpenVINO director unavailable; check startup logs")
        if not busy.acquire(blocking=False):
            raise HTTPException(503, "OpenVINO director is busy", headers={"Retry-After": "1"})
        try:
            result = director.generate(board)
            response.headers["X-Ludo-Device-Label"] = director.device_label
            try:
                log_event(app.state.db_path, str(match_id) if match_id else None, board.current_turn,
                          result, result.intel_device)
            except sqlite3.Error:
                LOG.exception("Unable to log the completed AI event")
            return result
        except RuntimeError:
            LOG.exception("OpenVINO inference failed")
            raise HTTPException(503, "OpenVINO inference failed") from None
        finally:
            busy.release()

    return app


app = create_app()
