from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.resource import Resource
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import DomainService, require
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends

from .models import SchoolConfiguration
from .service import RevisionCommand, digest, execute, reject


class ConfigurationRead(DomainRead):
    locale: Literal["cs", "en"]
    timezone: str
    revision: str
    locale_priority: list[str] = ["user.locale", "school.locale", "default.cs"]
    interval_semantics: str = "half_open"
    local_time_semantics: str = "school_timezone_without_offset"
    instant_semantics: str = "offset_required"


class ConfigurationWrite(RevisionCommand):
    locale: Literal["cs", "en"]
    timezone: str


def configuration(repo: Any) -> dict[str, Any]:
    rows = repo.rows("school_configuration", id="school")
    return (
        rows[0]
        if rows
        else {
            "id": "school",
            "locale": "cs",
            "timezone": "Europe/Prague",
            "updated_by": None,
            "updated_at": None,
        }
    )


def school_zone(repo: Any) -> ZoneInfo:
    return ZoneInfo(configuration(repo)["timezone"])


router = APIRouter(
    prefix="/system/configuration",
    tags=["system configuration"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def service(session: SessionDep) -> DomainService:
    return DomainService(
        session,
        Resource(
            "school_configuration",
            SchoolConfiguration,
            DomainInput,
            DomainInput,
            ConfigurationRead,
            "profile.self.read",
        ),
    )


@router.get("", response_model=ConfigurationRead)
def read_configuration(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session)
    return current.transaction(
        actor,
        "profile.self.read",
        lambda _fresh: (
            configuration(current.repo)
            | {"revision": digest(configuration(current.repo))}
        ),
    )


@router.put("", response_model=ConfigurationRead)
def write_configuration(
    payload: ConfigurationWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)
    permission = (
        "school.manage" if "school.manage" in actor.permissions else "roles.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            previous = configuration(current.repo)
            if payload.expected_revision != digest(previous):
                reject(
                    "stale_revision",
                    "Nastavení se mezitím změnilo.",
                    current_revision=digest(previous),
                )
            try:
                ZoneInfo(payload.timezone)
            except (ZoneInfoNotFoundError, ValueError):
                require(False, "Použij platné časové pásmo IANA.")
            entity = (
                current.repo.entity(SchoolConfiguration, {"id": "school"})
                if current.repo.rows("school_configuration", id="school")
                else SchoolConfiguration()
            )
            entity.locale = payload.locale
            entity.timezone = payload.timezone
            entity.updated_by = fresh.user.id
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "system.configuration_changed",
                "school_configuration",
                "school",
                before=previous,
                after=entity.model_dump(mode="json"),
            )
            return ConfigurationRead.model_validate(
                entity.model_dump() | {"revision": digest(entity.model_dump())}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "system.configuration", None, apply
        )

    return current.transaction(actor, permission, action)
