from bod_core.domain.router import domain_router
from fastapi import APIRouter

from ..planning_schemas import PlanningErrorResponse


def planning_router(tag: str) -> APIRouter:
    return domain_router(
        "/timetable", tag, responses={409: {"model": PlanningErrorResponse}}
    )
