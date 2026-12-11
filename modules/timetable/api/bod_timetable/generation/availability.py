from collections import defaultdict
from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from ..repository import PlanningSnapshot

ResourceAbsences = dict[date, list[tuple[str, UUID, int, int]]]


def resource_absences(
    snapshot: PlanningSnapshot,
    start: date,
    end: date,
    zone: ZoneInfo,
    teachers: set[UUID],
    rooms: set[UUID],
) -> ResourceAbsences:
    by_day: ResourceAbsences = defaultdict(list)
    reservable = {
        row["id"]: row["room_id"]
        for row in snapshot.rows("reservable_resources")
        if row["room_id"] in rooms
    }
    sources = (
        [
            ("teacher_unavailability", row["teacher_id"], row)
            for row in snapshot.rows("teacher_unavailability")
            if row["teacher_id"] in teachers
        ]
        + [
            ("room_unavailability", row["room_id"], row)
            for row in snapshot.rows("room_unavailability")
            if row["room_id"] in rooms
        ]
        + [
            ("room_unavailability", reservable[row["resource_id"]], row)
            for row in snapshot.rows("resource_reservations")
            if row["status"] == "active" and row["resource_id"] in reservable
        ]
    )
    lower = datetime.combine(start, time.min, zone)
    upper = datetime.combine(end, time.min, zone)
    for kind, identity, row in sources:
        left = max(lower, row["starts_at"].astimezone(zone))
        right = min(upper, row["ends_at"].astimezone(zone))
        day = left.date()
        while day < end and left < right:
            midnight = datetime.combine(day, time.min, zone)
            following = midnight + timedelta(days=1)
            stop = min(right, following)
            by_day[day].append(
                (
                    kind,
                    identity,
                    int((left - midnight).total_seconds()),
                    int((stop - midnight).total_seconds()),
                )
            )
            left = following
            day += timedelta(days=1)
    return dict(by_day)
