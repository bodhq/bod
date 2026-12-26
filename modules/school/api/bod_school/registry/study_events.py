from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import reject
from pydantic import Field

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
