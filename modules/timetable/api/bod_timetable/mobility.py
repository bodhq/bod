from collections import defaultdict
from collections.abc import Iterator
from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import instant

from .checks import TimetableIssue


def qualification_status(
    repo: DomainRepository, teacher_id: UUID, subject_id: UUID, day: date
) -> Literal["qualified", "not_qualified", "unknown"]:
    rows = repo.rows(
        "teacher_subject_qualifications", teacher_id=teacher_id, subject_id=subject_id
    )
    row = next(
        (
            r
            for r in rows
            if r["valid_from"] <= day and (r["valid_to"] is None or day < r["valid_to"])
        ),
        None,
    )
    if row:
        return "qualified" if row["status"] == "qualified" else "not_qualified"
    return "unknown"


def qualification_interval_status(
    repo: DomainRepository, teacher_id: UUID, subject_id: UUID, start: date, end: date
) -> Literal["qualified", "not_qualified", "unknown"]:
    rows = sorted(
        repo.rows(
            "teacher_subject_qualifications",
            teacher_id=teacher_id,
            subject_id=subject_id,
        ),
        key=lambda r: r["valid_from"],
    )
    cursor = start
    for row in rows:
        stop = row["valid_to"] or date.max
        if stop <= cursor or row["valid_from"] >= end:
            continue
        if row["valid_from"] > cursor:
            return "unknown"
        if row["status"] != "qualified":
            return "not_qualified"
        cursor = min(stop, end)
        if cursor == end:
            return "qualified"
    return "unknown"


def qualification_issues(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> Iterator[TimetableIssue]:
    qualifications: dict[tuple[UUID, UUID], list[dict[str, Any]]] = defaultdict(list)
    for r in repo.rows("teacher_subject_qualifications"):
        qualifications[(r["teacher_id"], r["subject_id"])].append(r)
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    for row in lessons:
        day = row["starts_at"].date()
        record = next(
            (
                r
                for r in qualifications[(row["teacher_id"], row["subject_id"])]
                if r["valid_from"] <= day
                and (r["valid_to"] is None or day < r["valid_to"])
            ),
            None,
        )
        known = record is not None
        if known and record is not None and record["status"] == "qualified":
            continue
        entry = entries[row["timetable_entry_id"]]
        yield TimetableIssue(
            code="teacher_not_qualified" if known else "teacher_qualification_unknown",
            severity="warning",
            message="Podle uložených podkladů nemá učitel odbornost pro předmět."
            if known
            else "Pro předmět a datum výuky není doložena odbornost učitele.",
            teacher_id=row["teacher_id"],
            entry_ids=[entry["id"]],
            teaching_assignment_ids=[entry["teaching_assignment_id"]],
            cycle_week_id=entry["cycle_week_id"],
            first_date=day,
        )


def transfer_issues(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    *,
    include_warnings: bool,
) -> Iterator[TimetableIssue]:
    from bod_core.operations.configuration import school_zone

    zone = school_zone(repo)
    times = {
        (r["from_room_id"], r["to_room_id"]): r["seconds"]
        for r in repo.rows("room_transfer_times")
    }
    if not times and not include_warnings:
        return
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    people: dict[tuple[str, UUID, date], list[int]] = defaultdict(list)
    ordering = [
        (instant(row["starts_at"]), str(row["timetable_entry_id"])) for row in lessons
    ]
    for index, row in enumerate(lessons):
        day = instant(row["starts_at"]).astimezone(zone).date()
        people[("teacher", row["teacher_id"], day)].append(index)
        for student_id in row["students"]:
            people[("student", student_id, day)].append(index)
    # shodny denni sled hodin pocitame jednou, dotcene osoby ve vystupu zachovame
    routes: dict[tuple[int, ...], dict[str, set[UUID]]] = {}
    for (kind, person_id, _day), indices in people.items():
        route = routes.setdefault(
            tuple(indices), {"teacher_ids": set(), "student_ids": set()}
        )
        route[kind + "_ids"].add(person_id)
    pairs: dict[tuple[Any, ...], dict[str, Any]] = {}
    for route_indices, participants in routes.items():
        ordered = [
            lessons[index] for index in sorted(route_indices, key=ordering.__getitem__)
        ]
        previous = ordered[0]
        for row in ordered[1:]:
            if instant(previous["ends_at"]) > instant(row["starts_at"]):
                if instant(row["ends_at"]) > instant(previous["ends_at"]):
                    previous = row
                continue
            origin, destination = previous["room_id"], row["room_id"]
            if origin is not None and destination is not None and origin != destination:
                seconds = times.get((origin, destination))
                available = max(
                    0,
                    int(
                        (
                            instant(row["starts_at"]) - instant(previous["ends_at"])
                        ).total_seconds()
                    ),
                )
                if (seconds is None and include_warnings) or (
                    seconds is not None and seconds > available
                ):
                    key = (
                        previous["timetable_entry_id"],
                        row["timetable_entry_id"],
                        previous["starts_at"],
                        row["starts_at"],
                    )
                    pair = pairs.setdefault(
                        key,
                        {
                            "before": previous,
                            "after": row,
                            "teacher_ids": set(),
                            "student_ids": set(),
                            "seconds": seconds,
                            "available": available,
                        },
                    )
                    pair["teacher_ids"].update(participants["teacher_ids"])
                    pair["student_ids"].update(participants["student_ids"])
            previous = row
    for pair in pairs.values():
        before, after = pair["before"], pair["after"]
        ids = sorted(
            {before["timetable_entry_id"], after["timetable_entry_id"]}, key=str
        )
        regular_ids = [identity for identity in ids if identity in entries]
        extra_ids = sorted(
            {
                row["extra_lesson_id"]
                for row in (before, after)
                if row.get("extra_lesson_id") is not None
            },
            key=str,
        )
        yield TimetableIssue(
            code="transfer_time_unknown"
            if pair["seconds"] is None
            else "transfer_time_insufficient",
            severity="warning" if pair["seconds"] is None else "error",
            message="Pro přesun mezi místnostmi není uložena ověřená doba."
            if pair["seconds"] is None
            else "Mezi hodinami není dost času na přesun.",
            entry_ids=regular_ids,
            extra_lesson_ids=extra_ids,
            teaching_assignment_ids=sorted(
                {entries[i]["teaching_assignment_id"] for i in regular_ids}, key=str
            ),
            cycle_week_id=(
                entries[after["timetable_entry_id"]]["cycle_week_id"]
                if after["timetable_entry_id"] in entries
                else entries[regular_ids[0]]["cycle_week_id"]
                if regular_ids
                else None
            ),
            first_date=instant(after["starts_at"]).astimezone(zone).date(),
            teacher_id=next(iter(pair["teacher_ids"]), None),
            student_ids=sorted(pair["student_ids"], key=str),
            shared_student_count=len(pair["student_ids"]),
            from_room_id=before["room_id"],
            to_room_id=after["room_id"],
            required_transfer_seconds=pair["seconds"],
            available_transfer_seconds=pair["available"],
        )
