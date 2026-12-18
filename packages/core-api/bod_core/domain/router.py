from typing import Any

from fastapi import APIRouter, Depends

from bod_core.auth.dependencies import mutation_guard, no_store
from bod_core.exceptions import ErrorResponse

from .schemas import Pagination as Pagination

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    code: {"model": ErrorResponse} for code in (401, 403, 404, 409, 422, 503)
}


def domain_router(
    prefix: str, tag: str, *, responses: dict[int | str, dict[str, Any]] | None = None
) -> APIRouter:
    return APIRouter(
        prefix=prefix,
        tags=[tag],
        dependencies=[Depends(mutation_guard), Depends(no_store)],
        responses=ERROR_RESPONSES | (responses or {}),
    )
