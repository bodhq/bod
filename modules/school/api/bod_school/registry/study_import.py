"""Versioned, atomic migration of a single student's history at one institution."""

from collections import Counter, defaultdict
from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService
from bod_core.domain.workflows import audit
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, reject
from pydantic import Field, field_validator

from .models import RegistryStudyEvent
from .report_profile import bundle_revision, code_indexes
from .study_events import EventType
from .study_review import ADMISSIONS, CHANGES, DEPARTURES


class EventValues(DomainInput):
    event_type: EventType
    effective_on: date
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    reason_code: str | None = Field(default=None, max_length=100)

    @field_validator("field_code", "form_code", "reason_code", mode="before")
    @classmethod
    def empty_code(cls, value: Any) -> Any:
        return None if isinstance(value, str) and not value.strip() else value

    def values(self) -> dict[str, Any]:
        return self.model_dump(exclude={"source_id", "source_reference"})


class SourceEvent(EventValues):
    source_id: str = Field(pattern=r"^[a-zA-Z0-9._:-]{1,128}$")


class TransferEvent(EventValues):
    source_reference: str = Field(min_length=1, max_length=1000)

    @property
    def source_id(self) -> str:
        # Keep free text out of stored command responses.
        return digest(self.source_reference.strip())


class Scope(DomainInput):
    version: Literal[1]
    student_id: UUID
    institution_id: UUID


class StudyTransfer(Scope):
    events: list[TransferEvent] = Field(min_length=1, max_length=500)


class ConfirmTransfer(StudyTransfer, RevisionCommand):
    pass


class StudyImport(Scope):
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


def prepare(current: DomainService, payload: StudyImport | StudyTransfer) -> ImportPlan:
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
    slots = Counter((item.event_type, item.effective_on) for item in payload.events)
    by_reference: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_slot: dict[tuple[str, date], list[dict[str, Any]]] = defaultdict(list)
    for event in saved:
        by_reference[(event["source_reference"] or "").strip()].append(event)
        by_slot[event["event_type"], event["effective_on"]].append(event)
    rows = []
    indexes = code_indexes()
    for item in payload.events:
        kind = item.event_type
        required = {}
        if kind in ADMISSIONS or kind == "form_changed" or item.form_code:
            required["form_code"] = "RAFS"
        if kind in ADMISSIONS or kind == "field_changed" or item.field_code:
            required["field_code"] = "RASO"
        if kind in DEPARTURES:
            required["reason_code"] = "RAUV"
        elif kind in ADMISSIONS:
            required["reason_code"] = "RAZV"
        elif item.reason_code:
            required["reason_code"] = "RAKZ" if kind in CHANGES else "unspecified"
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
        ref = reference(payload, item)
        slot = (kind, item.effective_on)
        prior = by_reference.get(ref, [])
        matches = by_slot.get(slot, [])
        active = [e for e in matches if e["id"] not in replaced]
        if sources[item.source_id] > 1 or slots[slot] > 1:
            row.status = "duplicate"
        elif prior or matches:
            # Never recreate a corrected row, even under a different source key.
            current_ids = {e["id"] for e in prior if e["id"] not in replaced}
            if (
                len(active) == 1
                and current_ids == {active[0]["id"]}
                and all(active[0][key] == value for key, value in item.values().items())
            ):
                row.status = "existing"
                row.event_id = active[0]["id"]
            else:
                row.status = "conflict"
        elif isinstance(item, TransferEvent) and ref.startswith("import-v1:"):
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


def reference(
    payload: StudyImport | StudyTransfer, event: SourceEvent | TransferEvent
) -> str:
    if isinstance(event, TransferEvent):
        return event.source_reference.strip()
    if isinstance(payload, StudyImport):
        return f"import-v1:{payload.source}:{event.source_id}"
    raise ValueError("Invalid source format")


def apply_import(
    current: DomainService,
    actor: AccessContext,
    payload: ConfirmImport | ConfirmTransfer,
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
    for index, row in enumerate(plan.rows):
        item = payload.events[index]
        if row.status == "existing":
            continue
        event = RegistryStudyEvent(
            **item.values(),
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
