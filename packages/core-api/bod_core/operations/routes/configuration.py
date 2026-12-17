from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.users.models import utcnow

from ..configuration import (
    ConfigurationRead,
    ConfigurationWrite,
    configuration,
    service,
)
from ..models import SchoolConfiguration
from ..service import digest, execute, reject

router = domain_router("/system/configuration", "system configuration")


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
