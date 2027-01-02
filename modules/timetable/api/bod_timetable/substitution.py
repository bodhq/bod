from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.media.service import permitted
from bod_core.modules import hook_results, run_hooks
from bod_core.users.models import utcnow
from fastapi.encoders import jsonable_encoder
from pydantic import Field, field_validator

from .analysis.substitution import (
    SubstitutionIssueChanges,
    SubstitutionScope,
    compare_substitution_findings,
    substitution_findings,
)
from .checks import TimetableIssue, summarize_issues
from .models import LessonChanges, TimetableChangeRequests
from .planning import command, fail, validation_service
from .planning_schemas import PlanningCommand
from .repository import PlanningSnapshot, resolved_lessons
from .resources import RESOURCES
from .schemas import LessonChangesCreate, LessonChangesRead
from .service import TimetableService, validate_replacements

UNVERIFIED_RULES = {
    "teacher_qualification_unknown": "unrecorded_teacher_qualifications",
    "transfer_time_unknown": "unrecorded_transfer_routes",
}


class BatchLessonChanges(PlanningCommand):
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)

    def command_data(self) -> dict[str, Any]:
        # otisk musi odlisit vynechane hodnoty od vyslovneho zruseni nahrady
        return self.model_dump(mode="json", exclude_unset=True)


class AgendaImpact(DomainRead):
    source_occurrence_id: UUID | None = None
    source_title: str | None = None
    source_starts_at: datetime | None = None
    source_ends_at: datetime | None = None
    occurrence_id: UUID
    source_type: str | None = None
    source_id: UUID | None = None
    disposition: Literal[
        "requires_correction",
        "update_draft",
        "link_preserved",
        "review",
        "conflict",
        "restricted",
    ]
    blocking: bool


class SubstitutionPreview(DomainRead):
    revision: str
    expires_at: datetime
    can_apply: bool
    blocking_reasons: list[str] = Field(
        default_factory=list,
        description=(
            "Kódy chyb rozvrhu a blokujících dopadů. Skrytý zdroj uvádí "
            "pouze obecný důvod restricted_dependency."
        ),
    )
    before: list[dict[str, Any]]
    after: list[dict[str, Any]]
    issues: list[TimetableIssue]
    checked_dates: list[date] = Field(default_factory=list)
    issue_changes: SubstitutionIssueChanges | None = None
    affected_teacher_ids: list[UUID]
    affected_student_ids: list[UUID]
    agenda_impacts: list[AgendaImpact] = Field(default_factory=list)
    unsupported_rules: list[str] = Field(
        default_factory=lambda: [
            "unrecorded_teacher_qualifications",
            "unrecorded_transfer_routes",
        ]
    )


class BatchLessonChangesResult(DomainRead):
    command_id: UUID
    revision: str
    changes: list[LessonChangesRead]


def lesson_summary(lesson: dict[str, Any]) -> dict[str, Any]:
    # zadost o zmenu hodiny nepotrebuje seznam zaku
    result = lesson.copy()
    students = result.pop("students", None)
    if students is not None:
        result["student_count"] = len(students)
    return result


def _replacement(
    change: LessonChangesCreate, old: dict[str, Any] | None
) -> dict[str, Any] | None:
    data = change.values_for_write(old)
    # Poslední odvolaná náhrada vrátí výuku k předloze. Prázdná nová
    # změna nebo obnova zrušené hodiny tímto způsobem přípustná není.
    if (
        old
        and old["change_type"] == change.change_type == "modified"
        and old["room_changed"]
        and "room_changed" in change.model_fields_set
        and not data["room_changed"]
        and not any(
            data[key]
            for key in (
                "replacement_room_id",
                "replacement_teacher_id",
                "replacement_date",
                "replacement_time_slot_id",
            )
        )
    ):
        require(not change.note, "Při odstranění změny nelze uložit novou poznámku.")
        return None
    return data


def substitution_state(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    changes: list[LessonChangesCreate],
    actor: AccessContext | None = None,
) -> tuple[PlanningSnapshot, SubstitutionPreview]:
    require(
        len({c.lesson_occurrence_id for c in changes}) == len(changes),
        "Hodina je v dávce vícekrát.",
    )
    all_before = resolved_lessons(snapshot, include_cancelled=True)
    selected_ids = {c.lesson_occurrence_id for c in changes}
    require(
        selected_ids <= {r["lesson_occurrence_id"] for r in all_before},
        "Některá konkrétní hodina neexistuje v publikované výuce.",
    )
    before = [r for r in all_before if r["lesson_occurrence_id"] in selected_ids]
    existing = {c["lesson_occurrence_id"]: c for c in snapshot.rows("lesson_changes")}
    resource = next(r for r in RESOURCES if r.name == "lesson_changes")
    validator = TimetableService(current.repo.db, resource)
    validator.repo = snapshot
    pending = []
    for change in changes:
        old = existing.get(change.lesson_occurrence_id)
        data = _replacement(change, old)
        if data is None:
            continue
        validator.validate_change(data, old, check_dependencies=False)
        pending.append(
            (
                old
                or {
                    "id": uuid4(),
                    "created_by": UUID(int=0),
                    "updated_by": UUID(int=0),
                    "created_at": utcnow(),
                    "updated_at": utcnow(),
                }
            )
            | data
        )
    proposed = snapshot.with_entries(snapshot.rows("timetable_entries"))
    proposed.data = proposed.data | {
        "lesson_changes": [
            c
            for c in snapshot.rows("lesson_changes")
            if c["lesson_occurrence_id"] not in selected_ids
        ]
        + pending
    }
    all_after = resolved_lessons(proposed, include_cancelled=True)
    after = [r for r in all_after if r["lesson_occurrence_id"] in selected_ids]
    scope = SubstitutionScope.from_lessons([*before, *after])
    findings = substitution_findings(proposed, all_after, scope)
    issue_changes = compare_substitution_findings(
        substitution_findings(snapshot, all_before, scope), findings
    )
    # stare chyby jinych hodin nesmi branit postupnemu reseni nepritomnosti
    issue_changes.existing = [
        issue
        for issue in issue_changes.existing
        if scope.entry_ids.intersection(issue.entry_ids)
    ]
    issues = summarize_issues([*issue_changes.introduced, *issue_changes.existing])
    impacts: list[AgendaImpact] = []
    hidden: set[tuple[UUID, bool]] = set()
    for batch in hook_results(
        "timetable.change_impacts", snapshot, before, after, actor
    ):
        for item in batch:
            if actor is not None and permitted(
                current, actor, item["source_type"], item["source_id"], False
            ):
                impacts.append(AgendaImpact.model_validate(item))
            else:
                key = (item["occurrence_id"], item["blocking"])
                if key not in hidden:
                    hidden.add(key)
                    impacts.append(
                        AgendaImpact(
                            occurrence_id=key[0],
                            disposition="restricted",
                            blocking=key[1],
                        )
                    )
    impacts.sort(
        key=lambda item: (
            str(item.occurrence_id),
            item.source_type or "",
            str(item.source_id or ""),
            item.disposition,
        )
    )
    blocking_reasons: set[str] = {
        issue.code for issue in issues if issue.severity == "error"
    }
    blocking_reasons.update(
        "restricted_dependency"
        if item.disposition == "restricted"
        else "agenda_" + item.disposition
        for item in impacts
        if item.blocking
    )
    with_roster = actor is not None and "timetable.substitute" in actor.permissions
    if not with_roster:
        before = [lesson_summary(row) for row in before]
        after = [lesson_summary(row) for row in after]
        issues = [issue.model_copy(update={"student_ids": []}) for issue in issues]
    return proposed, SubstitutionPreview(
        revision=snapshot.revision(),
        expires_at=utcnow() + timedelta(minutes=15),
        can_apply=not blocking_reasons,
        blocking_reasons=sorted(blocking_reasons),
        before=jsonable_encoder(before),
        after=jsonable_encoder(after),
        issues=issues,
        checked_dates=sorted(scope.dates),
        issue_changes=issue_changes if with_roster else None,
        unsupported_rules=sorted(
            {
                UNVERIFIED_RULES[issue.code]
                for issue in issues
                if issue.code in UNVERIFIED_RULES
            }
        ),
        affected_teacher_ids=sorted(
            {r["teacher_id"] for r in [*before, *after]}, key=str
        ),
        affected_student_ids=sorted(scope.student_ids, key=str) if with_roster else [],
        agenda_impacts=impacts,
    )


def persist_changes(
    current: TimetableService,
    fresh: AccessContext,
    snapshot: PlanningSnapshot,
    payload: BatchLessonChanges,
) -> BatchLessonChangesResult:
    proposed, preview = substitution_state(current, snapshot, payload.changes, fresh)
    if not preview.can_apply:
        fail(
            "substitution_invalid",
            "Změna výuky porušuje pravidla.",
            blocking_reasons=preview.blocking_reasons,
            issues=[i.model_dump(mode="json") for i in preview.issues],
            agenda_impacts=[
                item.model_dump(mode="json") for item in preview.agenda_impacts
            ],
        )
    resource = next(r for r in RESOURCES if r.name == "lesson_changes")
    changes_service = TimetableService(current.repo.db, resource)
    mutable_classbook = {
        item.occurrence_id
        for item in preview.agenda_impacts
        if item.source_type == "classbook_entries"
        and item.disposition == "update_draft"
    }
    validated: list[tuple[dict[str, Any] | None, dict[str, Any] | None]] = []
    setattr(changes_service.repo, "_batch_classbook_updates", mutable_classbook)  # noqa: B010
    try:
        for change in payload.changes:
            old_rows = current.repo.rows(
                "lesson_changes", lesson_occurrence_id=change.lesson_occurrence_id
            )
            old = old_rows[0] if old_rows else None
            data = _replacement(change, old)
            if data is None:
                assert old is not None
                changes_service.validate_delete(old, fresh)
                validated.append((None, old))
                continue
            # validace prevadi nahradni slot na zvoneni cilove verze
            changes_service.validate_change(data, old)
            validated.append((data, old))
    finally:
        delattr(changes_service.repo, "_batch_classbook_updates")
    selected_ids = {change.lesson_occurrence_id for change in payload.changes}
    before_lessons = [
        row
        for row in resolved_lessons(snapshot, include_cancelled=True)
        if row["lesson_occurrence_id"] in selected_ids
    ]
    after_lessons = [
        row
        for row in resolved_lessons(proposed, include_cancelled=True)
        if row["lesson_occurrence_id"] in selected_ids
    ]
    result = []
    written: list[tuple[dict[str, Any] | None, dict[str, Any] | None]] = []
    for data, old in validated:
        if data is None:
            assert old is not None
            removed = current.repo.entity(LessonChanges, {"id": old["id"]})
            changes_service.audit(fresh, removed, "deleted", old)
            current.repo.remove(removed)
            current.repo.flush()
            written.append((None, old))
            continue
        entity = (
            current.repo.entity(LessonChanges, {"id": old["id"]})
            if old
            else LessonChanges(
                **data,
                created_by=fresh.user.id,
                updated_by=fresh.user.id,
            )
        )
        if old:
            for k, v in data.items():
                setattr(entity, k, v)
            entity.updated_by = fresh.user.id
            entity.updated_at = utcnow()
        current.repo.add(entity)
        current.repo.flush()
        changes_service.audit(fresh, entity, "updated" if old else "created", old)
        written.append((entity.model_dump(), old))
        result.append(LessonChangesRead.model_validate(entity))
    run_hooks(
        "timetable.apply_changes", current.repo, fresh, before_lessons, after_lessons
    )
    for written_data, previous in written:
        changes_service.after_write(written_data, previous, fresh)
    return BatchLessonChangesResult(
        command_id=payload.command_id,
        revision=PlanningSnapshot(current.repo).revision(),
        changes=result,
    )


def apply_changes(
    current: TimetableService, actor: AccessContext, payload: BatchLessonChanges
) -> dict[str, Any]:
    return command(
        current,
        actor,
        payload,
        "lesson_changes_batch",
        UUID(int=0),
        lambda fresh, snapshot: persist_changes(current, fresh, snapshot, payload),
        permission="timetable.substitute",
    )


class ChangeProposal(PlanningCommand):
    reason: str = Field(min_length=1, max_length=10000)
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)


class ChangeRequestRead(DomainRead):
    id: UUID
    created_by: UUID
    reason: str
    changes: list[LessonChangesCreate]
    original_lessons: list[dict[str, Any]]
    revision: str
    status: Literal["proposed", "applied", "rejected", "withdrawn"]
    decision_by: UUID | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None

    @field_validator("original_lessons")
    @classmethod
    def summarize_lessons(cls, lessons: list[dict[str, Any]]) -> list[dict[str, Any]]:
        # plati i pro drive ulozene zadosti a odpovedi na opakovany prikaz
        return [lesson_summary(row) for row in lessons]


def propose(
    current: TimetableService, actor: AccessContext, payload: ChangeProposal
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> ChangeRequestRead:
        authorize(fresh.context_type == "teacher", "Návrh změny podává učitel.")
        ids = {c.lesson_occurrence_id for c in payload.changes}
        lessons = [
            r
            for r in resolved_lessons(snapshot, include_cancelled=True)
            if r["lesson_occurrence_id"] in ids
        ]
        require(len(lessons) == len(ids), "Výuka nebyla nalezena.")
        authorize(
            all(
                r["teacher_id"] == fresh.person_id
                or r["original_teacher_id"] == fresh.person_id
                for r in lessons
            ),
            "Navrhnout lze změnu vlastní výuky.",
        )
        require(len(payload.changes) == len(ids), "Hodina je v žádosti vícekrát.")
        validator = validation_service(current, snapshot)
        requested = []
        for change in payload.changes:
            data = change.model_dump()
            validator.validate_change(data, None, check_dependencies=False)
            requested.append(data)
        entity = TimetableChangeRequests(
            created_by=fresh.user.id,
            reason=payload.reason,
            changes=jsonable_encoder(requested),
            original_lessons=jsonable_encoder([lesson_summary(row) for row in lessons]),
            revision=snapshot.revision(),
        )
        current.repo.add(entity)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.change_proposed",
            "timetable_change_requests",
            str(entity.id),
            after={
                "lesson_occurrence_ids": sorted(map(str, ids)),
            },
            operation="created",
        )
        return ChangeRequestRead.model_validate(entity)

    return command(
        current,
        actor,
        payload,
        "change_proposal",
        UUID(int=0),
        action,
        permission="timetable.read",
        authorize_command=lambda fresh: authorize(
            fresh.context_type == "teacher", "Návrh změny podává učitel."
        ),
    )


class ProposalDecision(PlanningCommand):
    decision: Literal["apply", "reject", "withdraw"]
    note: str | None = Field(default=None, max_length=10000)


def proposal_changes(
    snapshot: PlanningSnapshot, requested: list[dict[str, Any]]
) -> list[LessonChangesCreate]:
    existing = {
        row["lesson_occurrence_id"]: row for row in snapshot.rows("lesson_changes")
    }
    result = []
    for item in requested:
        change = LessonChangesCreate.model_validate(item)
        validate_replacements(change.model_dump())
        old = existing.get(change.lesson_occurrence_id)
        if old is not None:
            # interni poznamku neprenasime do zadosti ani do odpovedi zadateli
            if old["note"] is not None:
                change.note = old["note"]
            if change.change_type == "modified" and old["change_type"] == "modified":
                if change.replacement_teacher_id is None:
                    change.replacement_teacher_id = old["replacement_teacher_id"]
                if not change.room_changed:
                    change.room_changed = old["room_changed"]
                    change.replacement_room_id = old["replacement_room_id"]
                if change.replacement_date is None:
                    change.replacement_date = old["replacement_date"]
                if change.replacement_time_slot_id is None:
                    change.replacement_time_slot_id = old["replacement_time_slot_id"]
        result.append(change)
    return result


def decide_proposal(
    current: TimetableService,
    actor: AccessContext,
    request_id: UUID,
    payload: ProposalDecision,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> ChangeRequestRead:
        entity = current.repo.entity(TimetableChangeRequests, {"id": request_id})
        require(entity.status == "proposed", "O návrhu již bylo rozhodnuto.")
        if payload.decision == "withdraw":
            authorize(entity.created_by == fresh.user.id, "Stáhnout lze vlastní návrh.")
            entity.status = "withdrawn"
        else:
            current.access.require(fresh, "timetable.substitute")
            if payload.decision == "apply":
                if entity.revision != snapshot.revision():
                    fail(
                        "stale_revision",
                        "Podklady návrhu se změnily. "
                        "Založ aktuální návrh nebo změnu zadej přímo.",
                        expected_revision=entity.revision,
                        current_revision=snapshot.revision(),
                    )
                persist_changes(
                    current,
                    fresh,
                    snapshot,
                    BatchLessonChanges(
                        command_id=payload.command_id,
                        expected_revision=payload.expected_revision,
                        changes=proposal_changes(snapshot, entity.changes),
                    ),
                )
            entity.status = "applied" if payload.decision == "apply" else "rejected"
        entity.decision_by = fresh.user.id
        entity.decision_note = payload.note
        entity.decided_at = utcnow()
        current.repo.add(entity)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.change_decided",
            "timetable_change_requests",
            str(request_id),
            after={"status": entity.status},
            operation="updated",
        )
        return ChangeRequestRead.model_validate(entity)

    return command(
        current,
        actor,
        payload,
        "change_decision",
        request_id,
        action,
        permission="timetable.read"
        if payload.decision == "withdraw"
        else "timetable.substitute",
    )


class SubstitutionPreviewRequest(DomainInput):
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)


class OwnTeachingLesson(DomainRead):
    lesson_occurrence_id: UUID | None
    timetable_entry_id: UUID
    teacher_id: UUID
    original_teacher_id: UUID
    timetable_version_id: UUID
    scheduled_date: date
    subject_id: UUID
    subject_name: str
    group_id: UUID
    group_name: str
    teacher_name: str
    original_teacher_name: str
    historical_teacher_ids: list[UUID]
    historical_teacher_names: list[str]
    assignment_status: Literal["current", "replaced", "cancelled"]
    is_retired: bool = False
    room_id: UUID | None
    room_name: str | None
    original_room_id: UUID | None
    original_room_name: str | None
    starts_at: datetime
    ends_at: datetime
    original_starts_at: datetime
    original_ends_at: datetime
    change_type: str | None


class OwnTeachingContext(DomainRead):
    revision: str
    lessons: list[OwnTeachingLesson]
    total: int
    offset: int
    limit: int


class ChangeRequestContext(DomainRead):
    request: ChangeRequestRead
    current_revision: str
    stale: bool
    allowed_decisions: list[Literal["apply", "reject", "withdraw"]]
    before: list["RequestLessonView"]
    after: list["RequestLessonView"]


class RequestLessonView(DomainRead):
    lesson_occurrence_id: UUID
    timetable_version_id: UUID
    scheduled_date: date
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    starts_at: datetime
    ends_at: datetime
    change_type: Literal["modified", "cancelled"] | None


class SubstituteRecommendation(DomainRead):
    change: LessonChangesCreate
    teacher_name: str | None = None
    room_code: str | None = None
    room_name: str | None = None
    score: float
    reasons: list[str]
    unverified_conditions: list[str]
    preview: SubstitutionPreview


class SubstituteRejection(DomainRead):
    candidate_id: UUID
    kind: Literal["teacher", "room"]
    reasons: list[str] = Field(min_length=1)


class SubstituteRecommendations(DomainRead):
    revision: str
    candidates: list[SubstituteRecommendation]
    evaluated_candidates: int
    search_complete: bool
    stop_reason: Literal["evaluation_limit", "time_limit"] | None = None
    rejected_candidates: list[SubstituteRejection] = Field(
        default_factory=list,
        description="Vyhodnocení a vyřazení kandidáti bez citlivých detailů. "
        "Limit počtu doporučení tento seznam nezkracuje.",
    )
    rejection_counts: dict[str, int] = Field(
        default_factory=dict,
        description=(
            "Počty vyřazených kandidátů podle důvodu. Jeden kandidát může mít "
            "více důvodů. Nevyhodnocení kandidáti se nezapočítávají."
        ),
    )


class SubstituteRequest(DomainInput):
    lesson_occurrence_id: UUID
    replace: Literal["teacher", "room"]
    limit: int = Field(default=10, ge=1, le=50, strict=True)
    max_evaluations: int = Field(default=100, ge=1, le=500, strict=True)
