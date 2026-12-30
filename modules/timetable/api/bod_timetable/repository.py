"""Resolve recurring entries and substitutions to concrete school-local times."""

import hashlib
import json
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_school.repository import RosterSnapshot
from sqlalchemy import func, inspect, select
from sqlmodel import SQLModel

from .calendar_history import PreviousTerm

SCHOOL_ZONE = ZoneInfo("Europe/Prague")


def generation_runs(
    repo: DomainRepository, version_id: UUID, offset: int, limit: int
) -> list[dict[str, Any]]:
    # historie nepotrebuje nacitat skolni snimky ani cele navrhy
    table = repo.table("timetable_runs")
    fields = [c for c in table.c if c.name not in {"inputs", "result", "worker_id"}]
    statement = (
        select(
            *fields,
            table.c.result["complete"].as_boolean().is_not(None).label("has_result"),
        )
        .where(table.c.timetable_version_id == version_id)
        .order_by(table.c.created_at.desc(), table.c.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return [dict(row) for row in repo.db.execute(statement).mappings()]


def room_label(room: dict[str, Any] | None) -> str | None:
    return (room.get("name") or room.get("code")) if room else None


def planning_teachers(repo: DomainRepository) -> list[dict[str, Any]]:
    users = repo.table("people")
    from bod_school.people import role_filter

    identities = select(users.c.id).where(role_filter(repo, users, "teacher"))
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
            "room_equipment_types",
            "room_fixed_equipment",
            "room_transfer_times",
            "room_distance_models",
            "room_connections",
            "teacher_subject_qualifications",
            "group_home_rooms",
            "room_unavailability",
            "buildings",
            "building_floors",
            "timetable_occurrence_transfers",
            "timetable_occurrence_retirements",
            "timetable_extra_lessons",
        }
        from bod_core.modules import definitions, table_available

        names.update(
            {
                "school_configuration",
                "reservable_resources",
                "resource_reservations",
                "classbook_entries",
            }
        )
        if "classbook" in definitions:
            names.add("attendance_records")
        optional = {
            "assignments": {
                "assignment_lesson_links",
                "school_assignments",
                "activity_context_links",
                "activity_versions",
                "activity_live_sessions",
            },
            "forms": {"form_context_links", "form_versions"},
            "calendar": {"school_events", "school_event_occurrences"},
        }
        for module, tables in optional.items():
            if module in definitions:
                names.update(tables)
        self.frozen = False
        self.data = {
            name: source.rows(name) for name in sorted(names) if table_available(name)
        }
        # Po přesunu a jeho odvolání jsou výjimky opět stejné, staré
        # náhledy ale nesmějí být potvrditelné. Historie přežije i rotaci auditu.
        # Před migrací historie zná model tabulku, ale stará databáze ji ještě nemá.
        history = source.table("timetable_lesson_change_history")
        if inspect(source.db.connection()).has_table(history.name):
            count = source.db.scalar(select(func.count()).select_from(history))
            if count:
                self.data[history.name] = [{"count": count}]
        if "classbook_entries" in self.data:
            self.data["classbook_entries"] = [
                {
                    key: row[key]
                    for key in (
                        "id",
                        "lesson_occurrence_id",
                        "updated_at",
                        "status",
                        "starts_at",
                        "ends_at",
                        "actual_teacher_id",
                        "actual_room_id",
                        "group_id",
                        "subject_id",
                    )
                }
                for row in self.data["classbook_entries"]
            ]
        minimal = {
            "attendance_records": ("id", "classbook_entry_id", "updated_at"),
            "assignment_lesson_links": ("id", "assignment_id", "lesson_occurrence_id"),
            "school_assignments": ("id", "status", "updated_at"),
            "activity_context_links": ("id", "version_id", "lesson_occurrence_id"),
            "activity_versions": ("id", "status", "published_at"),
            "activity_live_sessions": (
                "id",
                "version_id",
                "lesson_occurrence_id",
                "status",
                "updated_at",
            ),
            "form_context_links": ("id", "version_id", "lesson_occurrence_id"),
            "form_versions": ("id", "status", "published_at"),
            "school_events": (
                "id",
                "starts_at",
                "ends_at",
                "timezone",
                "target_group_ids",
                "status",
                "updated_at",
            ),
            "school_event_occurrences": (
                "id",
                "event_id",
                "starts_at",
                "ends_at",
                "status",
                "updated_at",
            ),
        }
        for table, fields in minimal.items():
            if table in self.data:
                self.data[table] = [
                    {key: row[key] for key in fields} for row in self.data[table]
                ]
        if "timetable_extra_lessons" in self.data:
            self.data["timetable_extra_lessons"] = [
                {
                    key: row[key]
                    for key in (
                        "id",
                        "school_year_id",
                        "group_id",
                        "subject_id",
                        "teacher_id",
                        "room_id",
                        "required_room_type_code",
                        "starts_at",
                        "ends_at",
                        "status",
                        "created_at",
                        "decided_at",
                    )
                }
                for row in self.data["timetable_extra_lessons"]
            ]
        # do snimku planovani neukladame kontakty ani ucty cele skoly
        teachers = planning_teachers(source)
        self.data["people"] = teachers
        self.data["school_person_roles"] = [
            {"person_id": row["id"], "role": "teacher"} for row in teachers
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
    include_change_details: bool = False,
    cancelled_terms: dict[UUID, PreviousTerm] | None = None,
    calendar_archive: bool = False,
) -> list[dict[str, Any]]:
    if versions is None:
        versions = [
            v
            for v in repo.rows("timetable_versions")
            if v["status"] in {"published", "archived"}
            and not v.get("is_fully_replaced", False)
        ]
    result: list[dict[str, Any]] = []
    roster = RosterSnapshot(repo)
    occurrences = {
        (o["timetable_entry_id"], o["scheduled_date"]): o
        for o in repo.rows("lesson_occurrences")
    }
    occurrence_by_id = {row["id"]: row for row in occurrences.values()}
    transfers = repo.rows("timetable_occurrence_transfers")
    for transfer in transfers:
        transferred_occurrence = occurrence_by_id.get(transfer["lesson_occurrence_id"])
        if transferred_occurrence is not None:
            occurrences[
                (transfer["timetable_entry_id"], transfer["scheduled_date"])
            ] = transferred_occurrence
    changes: dict[Any, dict[str, Any]] = {
        c["lesson_occurrence_id"]: c for c in repo.rows("lesson_changes")
    }
    # posledni termin slouzi pouze pro osobni prehled a kalendar
    if include_cancelled and cancelled_terms:
        for identity, term in cancelled_terms.items():
            previous = changes.get(identity)
            if previous and previous["change_type"] == "cancelled":
                changes[identity] = previous | {
                    "replacement_date": term.day,
                    "replacement_time_slot_id": term.slot_id,
                }
    change: dict[str, Any] | None
    occurrence: dict[str, Any] | None
    moved_dates: dict[Any, set[date]] = {}
    for (entry_id, scheduled_date), occurrence in occurrences.items():
        change = changes.get(occurrence["id"])
        if change and change["replacement_date"]:
            day = change["replacement_date"]
            if (date_from is None or date_from <= day) and (
                date_to is None or day < date_to
            ):
                moved_dates.setdefault(entry_id, set()).add(scheduled_date)
    slots = {s["id"]: s for s in repo.rows("time_slots")}
    assignments = {a["id"]: a for a in repo.rows("teaching_assignments")}
    all_entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    historical_teachers: dict[UUID, set[UUID]] = {}
    for identity, item in occurrence_by_id.items():
        source = all_entries.get(item["timetable_entry_id"])
        if source:
            historical_teachers[identity] = {
                assignments[source["teaching_assignment_id"]]["teacher_id"]
            }
    for transfer in transfers:
        target = all_entries.get(transfer["timetable_entry_id"])
        if target:
            historical_teachers.setdefault(transfer["lesson_occurrence_id"], set()).add(
                assignments[target["teaching_assignment_id"]]["teacher_id"]
            )
    for version in versions:
        if version.get("is_fully_replaced", False):
            continue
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
                cancelled = change is not None and change["change_type"] == "cancelled"
                slot = (
                    slots.get(slot_id, slots[entry["time_slot_id"]])
                    if cancelled
                    else slots[slot_id]
                )
                # po prevodu muze novy cas chybet ve starem zvoneni rusene udalosti
                if (
                    not cancelled
                    and not calendar_archive
                    and slot["time_grid_id"] != version["time_grid_id"]
                ):
                    from bod_core.domain.service import require

                    equivalent = [
                        candidate
                        for candidate in slots.values()
                        if candidate["time_grid_id"] == version["time_grid_id"]
                        and candidate["start_time"] == slot["start_time"]
                        and candidate["end_time"] == slot["end_time"]
                    ]
                    require(len(equivalent) == 1, "Náhradní zvonění nemá stejný čas.")
                    slot = equivalent[0]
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
                        **(
                            {
                                "change_id": change["id"],
                                "replacement_teacher_id": change[
                                    "replacement_teacher_id"
                                ],
                            }
                            if change and include_change_details
                            else {}
                        ),
                        "original_teacher_id": assignment["teacher_id"],
                        "historical_teacher_ids": sorted(
                            historical_teachers.get(occurrence["id"], set()), key=str
                        )
                        if occurrence
                        else [],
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


def referenced_people(
    repo: DomainRepository, identities: set[UUID]
) -> dict[UUID, dict[str, Any]]:
    people = referenced_rows(repo, "people", identities)
    # historicke zaznamy mohou odkazovat na sloucene osoby mimo projekci people
    missing = identities - people.keys()
    if missing and not (isinstance(repo, PlanningSnapshot) and repo.frozen):
        persons = repo.table("persons")
        query = select(
            persons.c.id,
            persons.c.display_name,
            persons.c.first_name,
            persons.c.last_name,
            persons.c.record_code.label("username"),
        ).where(persons.c.id.in_(missing))
        people.update(
            {row["id"]: dict(row) for row in repo.db.execute(query).mappings()}
        )
    return people


def effective_occurrence_entry(
    repo: DomainRepository, occurrence: dict[str, Any]
) -> dict[str, Any]:
    return effective_occurrence(repo, occurrence)[0]


def effective_occurrence(
    repo: DomainRepository, occurrence: dict[str, Any]
) -> tuple[dict[str, Any], date]:
    for transfer in repo.rows(
        "timetable_occurrence_transfers", lesson_occurrence_id=occurrence["id"]
    ):
        day = transfer["scheduled_date"]
        entry = repo.one("timetable_entries", id=transfer["timetable_entry_id"])
        version = repo.one("timetable_versions", id=entry["timetable_version_id"])
        if (
            version["status"] in {"published", "archived"}
            and not version.get("is_fully_replaced", False)
            and version["valid_from"] <= day
            and (version["valid_to"] is None or day < version["valid_to"])
        ):
            return entry, day
    return (
        repo.one("timetable_entries", id=occurrence["timetable_entry_id"]),
        occurrence["scheduled_date"],
    )


def retired_occurrence_lesson(
    repo: DomainRepository, retirement: dict[str, Any]
) -> dict[str, Any] | None:
    return retired_occurrence_lessons(repo, [retirement]).get(
        retirement["lesson_occurrence_id"]
    )


def retired_occurrence_lessons(
    repo: DomainRepository,
    retirements: list[dict[str, Any]],
    *,
    cancelled_terms: dict[UUID, PreviousTerm] | None = None,
) -> dict[UUID, dict[str, Any]]:
    entries = {row["id"]: row for row in repo.rows("timetable_entries")}
    versions = {row["id"]: row for row in repo.rows("timetable_versions")}
    groups: dict[tuple[UUID, date], set[tuple[UUID, UUID]]] = {}
    for retirement in retirements:
        entry = entries[retirement["source_entry_id"]]
        key = (entry["timetable_version_id"], retirement["source_scheduled_date"])
        groups.setdefault(key, set()).add(
            (entry["id"], retirement["lesson_occurrence_id"])
        )
    result: dict[UUID, dict[str, Any]] = {}
    for (version_id, day), identities in groups.items():
        historical = versions[version_id] | {
            "valid_from": day,
            "valid_to": day + timedelta(days=1),
            "is_fully_replaced": False,
        }
        for row in resolved_lessons(
            repo, [historical], include_cancelled=True, cancelled_terms=cancelled_terms
        ):
            if (row["timetable_entry_id"], row["lesson_occurrence_id"]) in identities:
                result[row["lesson_occurrence_id"]] = row
    return result


def assignment_workloads(
    repo: DomainRepository, assignment_ids: set[Any]
) -> dict[tuple[Any, Any], int]:
    return {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in repo.rows("teaching_assignment_weeks")
        if r["teaching_assignment_id"] in assignment_ids
    }
