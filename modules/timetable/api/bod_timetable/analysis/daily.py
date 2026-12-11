from collections import defaultdict
from datetime import date
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from ..lunch import minutes


def daily_profiles(
    lessons: list[dict[str, Any]],
    selected: list[dict[str, Any]],
    slots: list[dict[str, Any]],
    lunches: dict[tuple[UUID, date], list[tuple[float, float]]],
    zone: ZoneInfo,
    scope: str,
    entity_id: UUID | None,
) -> list[tuple[dict[str, Any], list[dict[str, Any]], dict[str, float]]]:
    if scope == "room":
        return []
    teachers = {r["teacher_id"] for r in selected}
    students = {s for r in selected for s in r["students"]}
    daily: dict[tuple[str, UUID, date], list[dict[str, Any]]] = defaultdict(list)
    # vyber urcuje osoby, ale jejich den vzdy obsahuje veskery skutecny rozvrh
    for row in lessons:
        day = row["starts_at"].astimezone(zone).date()
        if (
            scope in {"school", "teacher"}
            and row["teacher_id"] in teachers
            and (scope != "teacher" or row["teacher_id"] == entity_id)
        ):
            daily[("teacher", row["teacher_id"], day)].append(row)
        if scope != "teacher":
            for student in row["students"] & students:
                daily[("student", student, day)].append(row)
    profiles = []
    computed: dict[
        tuple[tuple[int, ...], tuple[tuple[float, float], ...]],
        tuple[list[dict[str, Any]], dict[str, float]],
    ] = {}
    for (kind, identity, day), values in sorted(daily.items(), key=lambda p: str(p[0])):
        key = (
            tuple(id(row) for row in values),
            tuple(lunches.get((identity, day), [])),
        )
        cached = computed.get(key)
        if cached is not None:
            rows, summary = cached
            profiles.append(
                (
                    {
                        "entity_type": kind,
                        "entity_id": str(identity),
                        "date": day.isoformat(),
                    },
                    rows,
                    summary,
                )
            )
            continue
        unique = {(r["timetable_entry_id"], r["starts_at"]): r for r in values}
        rows = sorted(unique.values(), key=lambda r: r["starts_at"])
        intervals = sorted(
            (
                minutes(r["starts_at"].astimezone(zone).time()),
                minutes(r["ends_at"].astimezone(zone).time()),
            )
            for r in rows
        )
        merged: list[tuple[float, float]] = []
        for start, end in intervals:
            if merged and start <= merged[-1][1]:
                merged[-1] = merged[-1][0], max(end, merged[-1][1])
            else:
                merged.append((start, end))
        first, last = merged[0][0], merged[-1][1]
        free_slots = [
            slot
            for slot in slots
            if first <= minutes(slot["start_time"])
            and minutes(slot["end_time"]) <= last
            and not any(
                minutes(slot["start_time"]) < end and start < minutes(slot["end_time"])
                for start, end in lunches.get((identity, day), [])
            )
            and not any(
                start < minutes(slot["end_time"]) and minutes(slot["start_time"]) < end
                for start, end in merged
            )
        ]
        profiles.append(
            (
                {
                    "entity_type": kind,
                    "entity_id": str(identity),
                    "date": day.isoformat(),
                },
                rows,
                {
                    "daily_load": len(rows),
                    "gaps": len(free_slots),
                    "gap_minutes": sum(
                        minutes(s["end_time"]) - minutes(s["start_time"])
                        for s in free_slots
                    ),
                    "day_start": first,
                    "day_end": last,
                    "day_span": last - first,
                    "teaching_minutes": sum(end - start for start, end in merged),
                    "room_transfers": sum(
                        1
                        for a, b in zip(rows, rows[1:], strict=False)
                        if a["room_id"]
                        and b["room_id"]
                        and a["room_id"] != b["room_id"]
                    ),
                },
            )
        )
        computed[key] = (rows, profiles[-1][2])
    return profiles
