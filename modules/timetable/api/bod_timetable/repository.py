"""Resolve recurring entries and substitutions to concrete school-local times."""

import hashlib
import json
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_school.repository import RosterSnapshot
from sqlalchemy import or_, select
from sqlmodel import SQLModel

SCHOOL_ZONE = ZoneInfo("Europe/Prague")


def planning_teachers(repo: DomainRepository) -> list[dict[str, Any]]:
    users = repo.table("users")
    roles = repo.table("user_roles")
    scopes = repo.table("role_school_scopes")
    identities = (
        select(roles.c.user_id)
        .outerjoin(scopes, scopes.c.role_code == roles.c.role_code)
        .where(
            or_(roles.c.role_code == "teacher", scopes.c.school_role_code == "teacher")
        )
    )
    query = select(
        *(
            users.c[name]
            for name in (
                "id",
                "username",
                "first_name",
                "last_name",
                "display_name",
                "is_active",
            )
        )
    ).where(users.c.id.in_(identities))
    return [dict(row) for row in repo.db.execute(query).mappings()]


def content_hash(value: Any) -> str:
    return hashlib.sha256(
        json.dumps(
            value,
            sort_keys=True,
            separators=(",", ":"),
            default=str,
        ).encode()
    ).hexdigest()


class PlanningSnapshot(DomainRepository):
    checkpoint: Callable[[], None] | None = None

    def __init__(self, source: DomainRepository) -> None:
        super().__init__(source.db, source.lock_namespace)
        from .resources import RESOURCES

        names = {r.name for r in RESOURCES} | {
            "school_years",
            "classes",
            "class_enrollments",
            "subjects",
            "teaching_groups",
            "teaching_group_memberships",
            "group_divisions",
            "rooms",
            "room_types",
            "room_transfer_times",
            "teacher_subject_qualifications",
            "group_home_rooms",
            "room_unavailability",
            "buildings",
            "building_floors",
            "role_school_scopes",
            "user_roles",
        }
        from bod_core.modules import table_available

        names.update(
            {
                "school_configuration",
                "reservable_resources",
                "resource_reservations",
                "classbook_entries",
            }
        )
        self.frozen = False
        self.data = {
            name: source.rows(name) for name in sorted(names) if table_available(name)
        }
        if "classbook_entries" in self.data:
            self.data["classbook_entries"] = [
                {
                    key: row[key]
                    for key in ("id", "lesson_occurrence_id", "updated_at", "status")
                }
                for row in self.data["classbook_entries"]
            ]
        self.data["users"] = [
            {key: row[key] for key in ("id", "is_active")}
            for row in source.rows("users")
        ]

    def rows(self, table_name: str, **filters: Any) -> list[dict[str, Any]]:
        if self.checkpoint is not None:
            self.checkpoint()
        if table_name not in self.data:
            if self.frozen:
                return []
            return super().rows(table_name, **filters)
        return [
            row
            for row in self.data[table_name]
            if all(row[k] == v for k, v in filters.items())
        ]

    def revision(self) -> str:
        return content_hash(
            {name: sorted(rows, key=content_hash) for name, rows in self.data.items()}
        )

    def with_entries(self, entries: list[dict[str, Any]]) -> "PlanningSnapshot":
        snapshot = object.__new__(PlanningSnapshot)
        DomainRepository.__init__(snapshot, self.db, self.lock_namespace)
        snapshot.data = self.data | {"timetable_entries": entries}
        snapshot.frozen = self.frozen
        snapshot.checkpoint = self.checkpoint
        return snapshot


def resolved_lessons(
    repo: DomainRepository,
    versions: list[dict[str, Any]] | None = None,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    include_cancelled: bool = False,
) -> list[dict[str, Any]]:
    if versions is None:
        versions = [
            v
            for v in repo.rows("timetable_versions")
            if v["status"] in {"published", "archived"}
        ]
    result: list[dict[str, Any]] = []
    roster = RosterSnapshot(repo)
    occurrences = {
        (o["timetable_entry_id"], o["scheduled_date"]): o
        for o in repo.rows("lesson_occurrences")
    }
    changes: dict[Any, dict[str, Any]] = {
        c["lesson_occurrence_id"]: c for c in repo.rows("lesson_changes")
    }
    change: dict[str, Any] | None
    occurrence: dict[str, Any] | None
    moved_dates: dict[Any, set[date]] = {}
    for occurrence in occurrences.values():
        change = changes.get(occurrence["id"])
        if change and change["replacement_date"]:
            day = change["replacement_date"]
            if (date_from is None or date_from <= day) and (
                date_to is None or day < date_to
            ):
                moved_dates.setdefault(occurrence["timetable_entry_id"], set()).add(
                    occurrence["scheduled_date"]
                )
    slots = {s["id"]: s for s in repo.rows("time_slots")}
    assignments = {a["id"]: a for a in repo.rows("teaching_assignments")}
    for version in versions:
        plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
        year = repo.one("school_years", id=plan["school_year_id"])
        school_zone = ZoneInfo(plan["timezone"])
        start = max(version["valid_from"] or year["starts_on"], year["starts_on"])
        end = min(version["valid_to"] or year["ends_on"], year["ends_on"])
        weeks = {
            w["week_starts_on"]: w["cycle_week_id"]
            for w in repo.rows(
                "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
            )
        }
        days = {
            d["calendar_date"]: d["is_teaching_day"]
            for d in repo.rows(
                "teaching_plan_calendar_days", teaching_plan_id=plan["id"]
            )
        }
        entries = repo.rows("timetable_entries", timetable_version_id=version["id"])
        window_start = max(start, date_from or start)
        window_end = min(end, date_to or end)
        dates = {
            window_start + timedelta(days=i)
            for i in range(max(0, (window_end - window_start).days))
        }
        for entry in entries:
            dates.update(
                day for day in moved_dates.get(entry["id"], set()) if start <= day < end
            )
        for current in sorted(dates):
            if isinstance(repo, PlanningSnapshot) and repo.checkpoint is not None:
                repo.checkpoint()
            monday = current - timedelta(days=current.weekday())
            for entry in entries:
                if (
                    entry["day_of_week"] != current.isoweekday()
                    or (weeks.get(monday) != entry["cycle_week_id"])
                    or not days.get(current, current.weekday() < 5)
                ):
                    continue
                assignment = assignments[entry["teaching_assignment_id"]]
                occurrence = occurrences.get((entry["id"], current))
                change = changes.get(occurrence["id"]) if occurrence else None
                if (
                    change
                    and change["change_type"] == "cancelled"
                    and not include_cancelled
                ):
                    continue
                actual_date: date = (
                    change["replacement_date"] if change else None
                ) or current
                if (date_from is not None and actual_date < date_from) or (
                    date_to is not None and actual_date >= date_to
                ):
                    continue
                slot_id = (
                    change["replacement_time_slot_id"] if change else None
                ) or entry["time_slot_id"]
                slot = slots[slot_id]
                room_id = entry["room_id"]
                if change and change["room_changed"]:
                    room_id = change["replacement_room_id"]
                result.append(
                    {
                        "timetable_entry_id": entry["id"],
                        "lesson_occurrence_id": occurrence["id"]
                        if occurrence
                        else None,
                        "timetable_version_id": version["id"],
                        "scheduled_date": current,
                        "group_id": assignment["group_id"],
                        "subject_id": assignment["subject_id"],
                        "teacher_id": (
                            change["replacement_teacher_id"] if change else None
                        )
                        or assignment["teacher_id"],
                        "room_id": room_id,
                        "change_type": change["change_type"] if change else None,
                        "original_teacher_id": assignment["teacher_id"],
                        "original_room_id": entry["room_id"],
                        "original_starts_at": datetime.combine(
                            current,
                            slots[entry["time_slot_id"]]["start_time"],
                            school_zone,
                        ),
                        "original_ends_at": datetime.combine(
                            current,
                            slots[entry["time_slot_id"]]["end_time"],
                            school_zone,
                        ),
                        "starts_at": datetime.combine(
                            actual_date, slot["start_time"], school_zone
                        ),
                        "ends_at": datetime.combine(
                            actual_date, slot["end_time"], school_zone
                        ),
                        "students": roster.students(
                            assignment["group_id"], actual_date
                        ),
                    }
                )
    return result


def filtered_page(
    repo: DomainRepository,
    model: type[SQLModel],
    offset: int,
    limit: int,
    **filters: Any,
) -> list[SQLModel]:
    """Apply filters before pagination; keep the existing stable primary-key order."""
    table = repo.table(str(model.__tablename__))
    query = select(model)
    for key, value in filters.items():
        if value is not None:
            query = query.where(table.c[key] == value)
    return list(
        repo.db.scalars(
            query.order_by(*table.primary_key.columns).offset(offset).limit(limit)
        ).all()
    )


def referenced_rows(
    repo: DomainRepository, name: str, identities: set[Any]
) -> dict[Any, dict[str, Any]]:
    if not identities:
        return {}
    if isinstance(repo, PlanningSnapshot):
        return {r["id"]: r for r in repo.rows(name) if r["id"] in identities}
    table = repo.table(name)
    rows = repo.db.execute(select(table).where(table.c.id.in_(identities))).mappings()
    return {row["id"]: dict(row) for row in rows}


def assignment_workloads(
    repo: DomainRepository, assignment_ids: set[Any]
) -> dict[tuple[Any, Any], int]:
    return {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in repo.rows("teaching_assignment_weeks")
        if r["teaching_assignment_id"] in assignment_ids
    }
