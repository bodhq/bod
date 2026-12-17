from typing import Any, Literal
from zoneinfo import ZoneInfo

from sqlmodel import Session

from bod_core.domain.resource import Resource
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService

from .models import SchoolConfiguration
from .schemas import RevisionCommand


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


def service(session: Session) -> DomainService:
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
