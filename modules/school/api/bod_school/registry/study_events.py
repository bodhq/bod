from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import reject
from pydantic import Field

from .study_codes import ADMISSIONS, CHANGES, DEPARTURES

EventType = Literal[
    "started",
    "transfer_in",
    "transfer_out",
    "interrupted",
    "resumed",
    "field_changed",
    "form_changed",
    "ended",
]


class StudyEventCreate(IdempotentCommand):
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None = Field(default=None, max_length=100)
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    source_reference: str | None = Field(
        default=None,
        max_length=1000,
        description=(
            "Stálá reference v rámci žáka a zařízení. "
            "Při opravě ji lze vynechat, nelze ji změnit."
        ),
    )
    corrects_event_id: UUID | None = None
    expected_corrected_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    correction_reason: str | None = Field(default=None, max_length=1000)


class StudyEventRead(DomainRead):
    id: UUID
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None
    field_code: str | None
    form_code: str | None
    source_reference: str | None
    corrects_event_id: UUID | None
    correction_reason: str | None
    recorded_by: UUID
    recorded_at: datetime
    revision: str
    superseded: bool = False
    official_codes_verified: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision({k: v for k, v in row.items() if k != "superseded"})
    }


def checked_source(
    payload: StudyEventCreate, history: list[dict[str, Any]]
) -> str | None:
    """Check uniqueness within one student and institution, including old versions."""
    source = (payload.source_reference or "").strip()
    by_id = {row["id"]: row for row in history}
    chain: set[UUID] = set()
    parent = payload.corrects_event_id
    original = ""
    while parent is not None and parent not in chain and parent in by_id:
        chain.add(parent)
        ancestor = by_id[parent]
        # Older corrections could omit a plain reference. Recover the closest
        # recorded one without rewriting any historical row.
        original = original or (ancestor["source_reference"] or "").strip()
        parent = ancestor["corrects_event_id"]
    if original:
        require(
            not source or source == original,
            "Zdroj události nelze při opravě změnit.",
            reason="registry_import_source_reserved",
        )
        source = original
    else:
        require(
            not source.startswith("import-v1:"),
            "Identifikátor je vyhrazen pro dávkový import.",
            reason="registry_import_source_reserved",
        )

    for row in history:
        if row["id"] in chain:
            continue
        same_source = source and (row["source_reference"] or "").strip() == source
        same_slot = (
            row["event_type"] == payload.event_type
            and row["effective_on"] == payload.effective_on
        )
        if same_source or same_slot:
            reject(
                "registry_study_import_conflict",
                "Zdroj nebo událost stejného typu k tomuto dni již existuje. "
                "Zkontrolujte historii a případně použijte opravu.",
            )
    return source or None


type StudySlot = tuple[str, date]


def timeline_conflict(
    history: list[dict[str, Any]],
    additions: list[StudySlot],
    correcting: UUID | None = None,
) -> set[StudySlot]:
    """Check one student's resulting history at one institution, by effective day."""
    replaced = {row["corrects_event_id"] for row in history}
    current = [row for row in history if row["id"] not in replaced]
    slots = additions + [
        (row["event_type"], row["effective_on"])
        for row in current
        if row["id"] != correcting
    ]
    days: dict[date, set[str]] = {}
    for kind, day in slots:
        days.setdefault(day, set()).add(kind)

    # A missing start can belong to a closed, partially migrated period.
    # A later admission starts a separate period. Moving an established
    # start past its departure must not silently create a partial history.
    boundaries = ADMISSIONS | DEPARTURES
    original = min(
        (row for row in current if row["event_type"] in boundaries),
        key=lambda row: row["effective_on"],
        default=None,
    )
    ordered = sorted(days)
    first = next(
        (days[day] & boundaries for day in ordered if days[day] & boundaries), set()
    )
    known_start = original is not None and original["event_type"] in ADMISSIONS
    state = "inactive" if first & ADMISSIONS or (first and known_start) else "unknown"
    previous: set[StudySlot] = set()
    for day in ordered:
        kinds = days[day]
        today = {(kind, day) for kind in kinds}
        transitions = kinds - CHANGES
        if len(transitions) > 1:
            return today
        if transitions:
            transition = next(iter(transitions))
            if transition in ADMISSIONS:
                if state != "inactive":
                    return previous | today
                state = "active"
            elif transition in DEPARTURES:
                if state == "inactive":
                    return previous | today
                state = "inactive"
            elif transition == "interrupted":
                if state not in {"active", "unknown"}:
                    return previous | today
                state = "interrupted"
            elif transition == "resumed":
                if state != "interrupted":
                    return previous | today
                state = "active"
            previous = {(transition, day)}
        if kinds & CHANGES and state not in {"active", "unknown"}:
            return previous | today
    return set()
