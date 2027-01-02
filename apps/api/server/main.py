import logging
from collections.abc import AsyncGenerator
from contextlib import ExitStack, asynccontextmanager

from bod_core.config import settings
from bod_core.database import engine
from bod_core.exceptions import (
    AppException,
    app_exception_handler,
    database_exception_handler,
    unexpected_exception_handler,
    validation_exception_handler,
)
from bod_core.redis import get_redis_client
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from server.api.router import api_router
from server.database import init_db


def safe_server_error(record: logging.LogRecord) -> bool:
    # Starlette předá neošetřenou výjimku Uvicornu i po vrácení obecné 500.
    # Text a parametry výjimky mohou obsahovat celé databázové záznamy.
    if record.exc_info or record.levelno >= logging.ERROR:
        record.msg = "Chyba serveru ASGI."
        record.args = ()
        record.exc_info = record.exc_text = record.stack_info = None
    return True


# Požadavek může obsahovat citlivou cestu, vyhledávací dotaz nebo hlavičky.
logging.getLogger("uvicorn.access").addFilter(lambda _: False)
logging.getLogger("uvicorn.asgi").addFilter(lambda _: False)
logging.getLogger("uvicorn.error").addFilter(safe_server_error)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    from bod_core.auth.delivery import start, stop
    from bod_core.modules import run_hooks
    from bod_core.notifications import push

    with ExitStack() as cleanup:
        init_db()
        push.start(engine)
        cleanup.callback(push.stop)
        cleanup.callback(stop)
        start(engine)
        cleanup.callback(run_hooks, "system.shutdown", engine)
        run_hooks("system.startup", engine)
        yield


app = FastAPI(
    title=settings.project_name,
    version=settings.version,
    description="Školní informační systém bod API",
    lifespan=lifespan,
)

app.add_exception_handler(AppException, app_exception_handler)
app.add_exception_handler(
    RequestValidationError,
    validation_exception_handler,
)
app.add_exception_handler(
    OperationalError,
    database_exception_handler,
)
app.add_exception_handler(Exception, unexpected_exception_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")


@app.get("/health", tags=["system"], response_model=dict[str, str])
def read_health() -> dict[str, str] | JSONResponse:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"status": "unhealthy", "detail": "Databáze není dostupná."},
        )
    if settings.redis_url:
        try:
            get_redis_client().ping()
        except RedisError:
            return JSONResponse(
                status_code=503,
                content={"status": "unhealthy", "detail": "Redis není dostupný."},
            )
    return {"status": "ok"}
