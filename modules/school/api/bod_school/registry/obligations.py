from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field

Status = Literal["planned", "in_progress", "submitted", "accepted", "external"]


class ObligationCreate(IdempotentCommand):
    institution_id: UUID
    code: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=250)
    source_reference: str = Field(min_length=1, max_length=1000)
    period_from: date
    period_to: date
    deadline: date | None = None
    owner_user_id: UUID | None = None


class ObligationUpdate(RevisionCommand):
    code: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=250)
    source_reference: str = Field(min_length=1, max_length=1000)
    period_from: date
    period_to: date
    deadline: date | None = None
    owner_user_id: UUID | None = None
    status: Status
    evidence_reference: str | None = Field(default=None, max_length=1000)
    reason: str = Field(min_length=1, max_length=1000)


class ObligationRead(DomainRead):
    id: UUID
    institution_id: UUID
    code: str
    title: str
    source_reference: str
    period_from: date
    period_to: date
    deadline: date | None
    owner_user_id: UUID | None
    status: Status
    evidence_reference: str | None
    created_by: UUID
    created_at: datetime
    revision: str
    status_origin: Literal["manually_recorded"] = "manually_recorded"
    applicability_verified: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate_input(
    current: DomainService,
    period_from: date,
    period_to: date,
    owner_user_id: UUID | None,
    status: Status,
    evidence_reference: str | None,
) -> None:
    require(period_from < period_to, "Konec období musí následovat po začátku.")
    if owner_user_id is not None:
        require(
            current.repo.one("users", id=owner_user_id)["is_active"],
            "Odpovědná osoba musí mít aktivní účet.",
        )
    require(
        status not in {"submitted", "accepted"}
        or bool(evidence_reference and evidence_reference.strip()),
        "Pro zaznamenání předání nebo přijetí uveď odkaz na doklad.",
        reason="registry_obligation_evidence_required",
    )
