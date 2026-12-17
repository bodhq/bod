from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, instant, require
from bod_core.users.models import utcnow
from pydantic import Field

from .analysis.schemas import UNSUPPORTED_RULES
from .analysis.service import analyze
from .checks import TimetableIssue
from .comparison import MetricDifference, compare_metrics
from .diagnostics import version_issues
from .models import TimetableOperations
from .planning import (
    command,
    fail,
    persist_placements,
    placement_issues,
    placement_state,
    validation_service,
)
from .planning_schemas import (
    ApplyPlacements,
    AssignmentWeekPlacement,
    PlacementResult,
    PlacementTerm,
    PlanningCommand,
)
from .repository import PlanningSnapshot, content_hash, resolved_lessons
from .schemas import TimetableEntriesRead
from .service import TimetableService


class ChangePreviewRequest(DomainInput):
    expected_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    replacements: list[AssignmentWeekPlacement] = Field(min_length=1, max_length=100)
    include_metrics: bool = True


class ChangePreview(DomainRead):
    id: UUID
    timetable_version_id: UUID
    revision: str
    expires_at: datetime
    can_apply: bool
    issues: list[TimetableIssue]
    before: list[dict[str, Any]]
    after: list[dict[str, Any]]
    affected_teacher_ids: list[UUID]
    affected_student_ids: list[UUID]
    soft_penalty_before: float
    soft_penalty_after: float
    metric_differences: list[MetricDifference] | None
    unsupported_rules: list[str]


def preview(
    current: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    payload: ChangePreviewRequest,
) -> ChangePreview:
    def action(fresh: AccessContext) -> ChangePreview:
        snapshot = PlanningSnapshot(current.repo)
        revision = snapshot.revision()
        if payload.expected_revision != revision:
            fail(
                "stale_revision",
                "Podklady náhledu se změnily.",
                expected_revision=payload.expected_revision,
                current_revision=revision,
            )
        proposed, affected_ids = placement_state(
            current, snapshot, version_id, payload.replacements
        )
        findings = version_issues(
            validation_service(current, proposed),
            proposed.one("timetable_versions", id=version_id),
        )
        issues = placement_issues(
            current,
            proposed,
            version_id,
            payload.replacements,
            affected_ids,
            version_findings=findings,
        )
        before = [
            e for e in snapshot.rows("timetable_entries") if e["id"] in affected_ids
        ]
        after = [
            e for e in proposed.rows("timetable_entries") if e["id"] in affected_ids
        ]
        differences: list[MetricDifference] | None = None
        if payload.include_metrics:
            original = analyze(current, snapshot, version_id, limit=1000000)
            changed = analyze(
                current, proposed, version_id, limit=1000000, version_findings=findings
            )
            before_penalty, after_penalty = original.soft_penalty, changed.soft_penalty
            differences = compare_metrics(original, changed)
        else:
            original_findings = version_issues(
                validation_service(current, snapshot),
                snapshot.one("timetable_versions", id=version_id),
            )
            before_penalty = sum(issue.penalty for issue in original_findings)
            after_penalty = sum(issue.penalty for issue in findings)
        people = [
            r
            for repo in (snapshot, proposed)
            for r in resolved_lessons(
                repo, [repo.one("timetable_versions", id=version_id)]
            )
            if r["timetable_entry_id"] in affected_ids
        ]
        # nahled uchovava jen pozice; do rozvrhu nic nezapisuje
        entity = TimetableOperations(
            actor_id=fresh.user.id,
            timetable_version_id=version_id,
            revision=revision,
            replacements=[p.model_dump(mode="json") for p in payload.replacements],
            before=[_json(e) for e in before],
            after=[_json(e) for e in after],
            expires_at=utcnow() + timedelta(minutes=15),
        )
        current.repo.add(entity)
        current.repo.flush()
        return ChangePreview(
            id=entity.id,
            timetable_version_id=version_id,
            revision=revision,
            expires_at=entity.expires_at,
            can_apply=not any(i.severity == "error" for i in issues),
            issues=issues,
            before=before,
            after=after,
            affected_teacher_ids=sorted({r["teacher_id"] for r in people}, key=str),
            affected_student_ids=sorted(
                set().union(*(r["students"] for r in people)), key=str
            ),
            soft_penalty_before=before_penalty,
            soft_penalty_after=after_penalty,
            metric_differences=differences,
            unsupported_rules=list(UNSUPPORTED_RULES),
        )

    return current.transaction(actor, "timetable.edit", action)


def _json(value: dict[str, Any]) -> dict[str, Any]:
    from fastapi.encoders import jsonable_encoder

    return dict(jsonable_encoder(value))


def apply_preview(
    current: TimetableService,
    actor: AccessContext,
    preview_id: UUID,
    payload: PlanningCommand,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> PlacementResult:
        operation = current.repo.entity(TimetableOperations, {"id": preview_id})
        authorize(operation.actor_id == fresh.user.id, "Náhled patří jinému uživateli.")
        require(operation.status == "preview", "Náhled byl již použit.")
        if instant(operation.expires_at) <= utcnow():
            fail(
                "preview_expired",
                "Platnost náhledu vypršela.",
                preview_id=str(preview_id),
            )
        if operation.revision != snapshot.revision():
            fail(
                "stale_revision",
                "Od náhledu se změnily podklady.",
                expected_revision=operation.revision,
                current_revision=snapshot.revision(),
            )
        result = persist_placements(
            current,
            fresh,
            snapshot,
            operation.timetable_version_id,
            ApplyPlacements(
                **payload.model_dump(),
                replacements=[
                    AssignmentWeekPlacement.model_validate(p)
                    for p in operation.replacements
                ],
            ),
        )
        result.operation_id = operation.id
        operation.status = "applied"
        operation.applied_at = utcnow()
        current.repo.add(operation)
        current.repo.flush()
        return result

    return command(current, actor, payload, "apply_preview", preview_id, action)


def undo(
    current: TimetableService,
    actor: AccessContext,
    operation_id: UUID,
    payload: PlanningCommand,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> PlacementResult:
        operation = current.repo.entity(TimetableOperations, {"id": operation_id})
        authorize(
            operation.actor_id == fresh.user.id, "Vrátit lze pouze vlastní operaci."
        )
        require(
            operation.status == "applied",
            "Operace není potvrzená nebo již byla vrácena.",
        )
        scopes = {
            (UUID(p["teaching_assignment_id"]), UUID(p["cycle_week_id"]))
            for p in operation.replacements
        }
        present = [
            e
            for e in snapshot.rows(
                "timetable_entries", timetable_version_id=operation.timetable_version_id
            )
            if (e["teaching_assignment_id"], e["cycle_week_id"]) in scopes
        ]
        if content_hash(
            sorted((_json(e) for e in present), key=lambda e: e["id"])
        ) != content_hash(sorted(operation.after, key=lambda e: e["id"])):
            fail(
                "undo_conflict",
                "Dotčenou výuku mezitím někdo upravil.",
                operation_id=str(operation_id),
            )
        replacements = [
            AssignmentWeekPlacement(
                teaching_assignment_id=a,
                cycle_week_id=w,
                terms=[
                    PlacementTerm(
                        entry_id=UUID(e["id"]),
                        day_of_week=e["day_of_week"],
                        time_slot_id=e["time_slot_id"],
                        room_id=e["room_id"],
                    )
                    for e in operation.before
                    if e["teaching_assignment_id"] == str(a)
                    and e["cycle_week_id"] == str(w)
                ],
            )
            for a, w in sorted(scopes, key=str)
        ]
        result = persist_placements(
            current,
            fresh,
            snapshot,
            operation.timetable_version_id,
            ApplyPlacements(**payload.model_dump(), replacements=replacements),
            restored_entries={
                TimetableEntriesRead.model_validate(
                    e
                ).id: TimetableEntriesRead.model_validate(e).model_dump()
                for e in operation.before
            },
        )
        result.operation_id = operation_id
        operation.status = "undone"
        operation.undone_by = payload.command_id
        current.repo.add(operation)
        current.access.repo.audit(
            fresh,
            "timetable.operation_undone",
            "timetable_operations",
            str(operation_id),
            after={"command_id": str(payload.command_id)},
            operation="updated",
        )
        current.repo.flush()
        return result

    return command(current, actor, payload, "undo", operation_id, action)


class OperationRead(DomainRead):
    id: UUID
    timetable_version_id: UUID
    revision: str
    status: Literal["preview", "applied", "undone"]
    created_at: datetime
    expires_at: datetime
    applied_at: datetime | None
    undone_by: UUID | None
    actor_id: UUID
    actor_name: str
    summary: "OperationSummary"


class OperationSummary(DomainRead):
    kind: Literal["placements"] = "placements"
    added_entries: int
    removed_entries: int
    changed_entries: int
    teaching_assignment_ids: list[UUID]
    cycle_week_ids: list[UUID]
