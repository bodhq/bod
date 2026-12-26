"""Versioned, atomic migration of a single student's history at one institution."""

from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService
from bod_core.domain.workflows import audit
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, reject
from pydantic import Field

from .models import RegistryStudyEvent
from .report_profile import bundle_revision, code_indexes
from .study_events import EventType
from .study_review import ADMISSIONS, DEPARTURES


class SourceEvent(DomainInput):
    source_id: str = Field(pattern=r"^[a-zA-Z0-9._:-]{1,128}$")
    event_type: EventType
    effective_on: date
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    reason_code: str | None = Field(default=None, max_length=100)


class StudyImport(DomainInput):
    version: Literal[1]
    student_id: UUID
    institution_id: UUID
    source: str = Field(pattern=r"^[a-zA-Z0-9._-]{1,64}$")
    events: list[SourceEvent] = Field(min_length=1, max_length=500)


class ConfirmImport(StudyImport, RevisionCommand):
    pass


class ImportRow(DomainRead):
    source_id: str
    event_id: UUID | None = None
    status: Literal["new", "existing", "duplicate", "conflict", "invalid", "created"]
    codes: dict[str, Literal["missing", "unknown", "valid"]]


class ImportPlan(DomainRead):
    rows: list[ImportRow]
    revision: str
    confirmation_available: bool
    code_bundle_revision: str


def prepare(current: DomainService, payload: StudyImport) -> ImportPlan:
    from collections import Counter

    repo = current.repo
    student = repo.one("registry_students", id=payload.student_id)
    institution = repo.one("registry_institutions", id=payload.institution_id)
    saved = repo.rows(
        "registry_study_events",
        student_id=payload.student_id,
        institution_id=payload.institution_id,
    )
    replaced = {event["corrects_event_id"] for event in saved}
    sources = Counter(item.source_id for item in payload.events)
    rows = []
    indexes = code_indexes()
    for item in payload.events:
        kind = item.event_type
        required = {}
        if kind in ADMISSIONS or kind == "form_changed" or item.form_code:
            required["form_code"] = "RAFS"
        if kind in ADMISSIONS or kind == "field_changed" or item.field_code:
            required["field_code"] = "RASO"
        if kind in DEPARTURES or kind in ADMISSIONS or item.reason_code:
            required["reason_code"] = (
                "RAUV"
                if kind in DEPARTURES
                else "RAZV"
                if kind in ADMISSIONS
                else "unspecified"
            )
        row = ImportRow(source_id=item.source_id, status="new", codes={})
        for key, catalog in required.items():
            value = getattr(item, key)
            row.codes[key] = (
                "missing"
                if not value
                else "valid"
                if value in indexes.get(catalog, {})
                else "unknown"
            )
        prior = [e for e in saved if e["source_reference"] == reference(payload, item)]
        if sources[item.source_id] > 1:
            row.status = "duplicate"
        elif prior:
            values = item.model_dump(exclude={"source_id"})
            if (
                len(prior) == 1
                and prior[0]["id"] not in replaced
                and all(prior[0][key] == value for key, value in values.items())
            ):
                row.status = "existing"
                row.event_id = prior[0]["id"]
            else:
                row.status = "conflict"
        elif any(value != "valid" for value in row.codes.values()):
            row.status = "invalid"
        rows.append(row)
    bundle = bundle_revision()
    revision = digest(
        [
            payload.model_dump(exclude={"command_id", "expected_revision"}),
            student,
            institution,
            sorted(saved, key=digest),
            bundle,
        ]
    )
    return ImportPlan(
        rows=rows,
        revision=revision,
        confirmation_available=all(row.status in {"new", "existing"} for row in rows),
        code_bundle_revision=bundle,
    )


def reference(payload: StudyImport, event: SourceEvent) -> str:
    return f"import-v1:{payload.source}:{event.source_id}"


def apply_import(
    current: DomainService, actor: AccessContext, payload: ConfirmImport
) -> dict[str, Any]:
    plan = prepare(current, payload)
    if plan.revision != payload.expected_revision:
        reject(
            "stale_revision",
            "Studijní historie se změnila.",
            current_revision=plan.revision,
        )
    if not plan.confirmation_available:
        reject("registry_study_import_conflict", "Opravte označené řádky importu.")
    for item, row in zip(payload.events, plan.rows, strict=True):
        if row.status == "existing":
            continue
        event = RegistryStudyEvent(
            **item.model_dump(exclude={"source_id"}),
            student_id=payload.student_id,
            institution_id=payload.institution_id,
            source_reference=reference(payload, item),
            recorded_by=actor.user.id,
        )
        current.repo.add(event)
        current.repo.flush()
        audit(current, actor, "registry.study_event_recorded", event)
        row.event_id = event.id
        row.status = "created"
    return plan.model_dump(mode="json")
