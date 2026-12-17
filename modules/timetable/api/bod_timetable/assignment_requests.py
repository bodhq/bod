from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import authorize
from bod_core.operations.configuration import school_zone
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_core.operations.service import digest
from bod_core.users.models import utcnow
from pydantic import Field


class AssignmentRequestCreate(IdempotentCommand):
    source_group_id: UUID
    target_school_year_id: UUID
    subject_id: UUID
    valid_from: date
    valid_to: date
    note: str | None = Field(default=None, max_length=10000)


class AssignmentRequestDecision(RevisionCommand):
    decision: Literal["approve", "reject", "withdraw"]
    note: str | None = Field(default=None, max_length=10000)


class AssignmentRequestRead(DomainRead):
    id: UUID
    teacher_id: UUID
    source_group_id: UUID
    target_school_year_id: UUID
    subject_id: UUID
    valid_from: date
    valid_to: date
    note: str | None
    status: Literal["proposed", "approved", "rejected", "withdrawn"]
    decided_by: UUID | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None
    revision: str


def project(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": digest(row)}


class AssignmentRequestChoice(DomainRead):
    source_group_id: UUID
    source_group_name: str
    source_school_year_id: UUID
    target_school_year_id: UUID
    target_school_year_name: str
    subject_id: UUID
    subject_name: str
    valid_from: date
    valid_to: date


def request_choices(repo: Any, actor: AccessContext) -> list[dict[str, Any]]:
    authorize(actor.context_type == "teacher", "Žádosti jsou určeny učiteli.")
    years = repo.rows("school_years")
    groups = {r["id"]: r for r in repo.rows("teaching_groups")}
    plans = {r["id"]: r for r in repo.rows("teaching_plans")}
    subjects = {r["id"]: r for r in repo.rows("subjects")}
    pairs = {
        (r["group_id"], r["subject_id"])
        for r in repo.rows("teaching_assignments", teacher_id=actor.person_id)
        if r["group_id"] in groups and r["teaching_plan_id"] in plans
    }
    today = utcnow().astimezone(school_zone(repo)).date()
    result = []
    for group_id, subject_id in pairs:
        group = groups[group_id]
        source = next(y for y in years if y["id"] == group["school_year_id"])
        future = sorted(
            (y for y in years if y["starts_on"] >= source["ends_on"]),
            key=lambda y: (y["starts_on"], str(y["id"])),
        )
        if not future or future[0]["starts_on"] <= today:
            continue
        for target in (y for y in future if y["starts_on"] == future[0]["starts_on"]):
            result.append(
                {
                    "source_group_id": group_id,
                    "source_group_name": group["name"],
                    "source_school_year_id": source["id"],
                    "target_school_year_id": target["id"],
                    "target_school_year_name": target["name"],
                    "subject_id": subject_id,
                    "subject_name": subjects[subject_id]["name"],
                    "valid_from": target["starts_on"],
                    "valid_to": target["ends_on"],
                }
            )
    return sorted(
        result,
        key=lambda row: (
            row["target_school_year_name"],
            row["source_group_name"],
            row["subject_name"],
            str(row["source_group_id"]),
            str(row["subject_id"]),
        ),
    )
