"""Deterministic iCalendar serialization for published timetable events."""

from datetime import UTC, date, datetime
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field, field_validator


class CalendarEvent(DomainRead):
    timetable_entry_id: UUID
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    last_modified: datetime
    sequence: int = Field(ge=0)
    summary: str
    location: str | None = None
    cancelled: bool = False

    @field_validator("starts_at", "ends_at", "last_modified")
    @classmethod
    def aware_datetime(cls, value: datetime) -> datetime:
        if value.utcoffset() is None:
            raise ValueError("datetime_requires_timezone")
        return value


def escape_text(value: str) -> str:
    value = "".join(
        character
        if character in "\t\r\n" or (ord(character) >= 32 and ord(character) != 127)
        else " "
        for character in value
    )
    return (
        value.replace("\\", "\\\\")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\n", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def fold_line(line: str) -> bytes:
    output: list[bytes] = []
    current = bytearray()
    limit = 75
    for character in line:
        encoded = character.encode("utf-8")
        if len(current) + len(encoded) > limit:
            output.append(bytes(current))
            current = bytearray(b" ")
            limit = 75
        current.extend(encoded)
    output.append(bytes(current))
    return b"\r\n".join(output)


def utc_stamp(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def render_calendar(events: list[CalendarEvent]) -> bytes:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//bod//Timetable//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    seen: set[tuple[UUID, date]] = set()
    for event in sorted(
        events, key=lambda row: (row.scheduled_date, str(row.timetable_entry_id))
    ):
        identity = (event.timetable_entry_id, event.scheduled_date)
        if identity in seen:
            raise ValueError("duplicate_calendar_event")
        if event.ends_at <= event.starts_at:
            raise ValueError("invalid_calendar_interval")
        seen.add(identity)
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:{event.timetable_entry_id}-{event.scheduled_date:%Y%m%d}@bod",
                f"SEQUENCE:{event.sequence}",
                f"DTSTAMP:{utc_stamp(event.last_modified)}",
                f"LAST-MODIFIED:{utc_stamp(event.last_modified)}",
                f"DTSTART:{utc_stamp(event.starts_at)}",
                f"DTEND:{utc_stamp(event.ends_at)}",
                f"SUMMARY:{escape_text(event.summary)}",
            ]
        )
        if event.location is not None:
            lines.append(f"LOCATION:{escape_text(event.location)}")
        if event.cancelled:
            lines.append("STATUS:CANCELLED")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return b"\r\n".join(fold_line(line) for line in lines) + b"\r\n"
