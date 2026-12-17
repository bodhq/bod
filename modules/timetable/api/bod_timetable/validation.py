from datetime import date
from typing import Any

from bod_core.access.repository import AccessError
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant, require
from bod_core.users.models import utcnow

from .checks import lesson_issues
from .repository import SCHOOL_ZONE, resolved_lessons


def validate_collisions(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    *,
    check_unavailability: bool = True,
    check_resources: bool = True,
) -> None:
    for issue in lesson_issues(
        repo,
        lessons,
        check_unavailability=check_unavailability,
        check_resources=check_resources,
    ):
        raise AccessError(
            "conflict"
            if issue.code.endswith(("_collision", "_unavailable"))
            else "invalid_request",
            issue.message,
            reason="timetable_" + issue.code,
            context=issue.model_dump(mode="json", exclude={"message"}),
        )


def validate_published(
    repo: DomainRepository,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    check_resources: bool = True,
) -> None:
    if date_from is None:
        date_from = utcnow().astimezone(SCHOOL_ZONE).date()
    versions = [v for v in repo.rows("timetable_versions") if v["status"] != "draft"]
    published_plans = {v["teaching_plan_id"] for v in versions}
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    for assignment in repo.rows("teaching_assignments"):
        if assignment["teaching_plan_id"] in published_plans:
            require(
                groups[assignment["group_id"]]["school_year_id"]
                == plans[assignment["teaching_plan_id"]]["school_year_id"],
                "Skupina publikovaného plánu má jiný školní rok.",
            )
    years = {y["id"]: y for y in repo.rows("school_years")}
    # presunuta vyuka take musi zustat uvnitr skolniho roku sveho planu
    versions = [
        version
        for version in versions
        if years[plans[version["teaching_plan_id"]]["school_year_id"]]["ends_on"]
        > date_from
        and (
            date_to is None
            or years[plans[version["teaching_plan_id"]]["school_year_id"]]["starts_on"]
            < date_to
        )
    ]
    if not versions:
        return
    validate_collisions(
        repo,
        resolved_lessons(repo, versions, date_from=date_from, date_to=date_to),
        check_unavailability=False,
        check_resources=check_resources,
    )
    from bod_core.operations.configuration import school_zone

    from .extra_lessons import extra_findings

    for extra in repo.rows("timetable_extra_lessons", status="published"):
        day = instant(extra["starts_at"]).astimezone(school_zone(repo)).date()
        if day < date_from or (date_to is not None and day >= date_to):
            continue
        for issue in extra_findings(repo, extra):
            if issue.code in {"teacher_unavailable", "room_unavailable"}:
                continue
            if not check_resources and issue.code in {
                "room_missing",
                "room_inactive",
                "room_capacity",
                "room_type",
                "reservation_collision",
            }:
                continue
            raise AccessError(
                "conflict",
                issue.message,
                reason="timetable_" + issue.code,
                context=issue.model_dump(mode="json", exclude={"message"}),
            )
