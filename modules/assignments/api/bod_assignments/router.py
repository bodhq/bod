from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.media.models import MediaLink
from bod_core.modules import hook_results, run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from bod_school.audiences import (
    SchoolAudience,
    record_recipient_allowed,
    record_students,
    teaches_group,
)
from bod_school.bulk_enrollment import (
    EnrollmentTransferPreviewRequest,
    calculate_preview,
)
from bod_school.domain_service import SchoolDomainService
from bod_school.parent_access import school_today
from bod_school.repository import group_students
from bod_school.resources import RESOURCES as SCHOOL_RESOURCES
from fastapi import APIRouter, Depends, Query
from pydantic import Field, field_validator
from sqlalchemy import and_, false, or_, select, true

from .models import (
    AssignmentAttempt,
    AssignmentDraft,
    AssignmentSubmission,
    AssignmentVersion,
    SchoolAssignment,
    SubmissionRevision,
)
from .notifications import recipients as notification_recipients

router = APIRouter(
    prefix="/assignments",
    tags=["assignments"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class EnrollmentAssignmentImpactRequest(EnrollmentTransferPreviewRequest):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class EnrollmentAssignmentStudentImpact(DomainRead):
    student_id: UUID
    direction: Literal["leaving", "joining"]
    in_recipient_snapshot: bool
    valid_from: date
    valid_to: date


class EnrollmentAssignmentImpactItem(DomainRead):
    assignment_id: UUID
    title: str
    group_id: UUID
    subject_id: UUID
    due_at: datetime
    students: list[EnrollmentAssignmentStudentImpact]


class EnrollmentAssignmentImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_assignments", "own_assignments"]
    total: int
    offset: int
    limit: int
    assignments: list[EnrollmentAssignmentImpactItem]


@router.post("/enrollment-impact", response_model=EnrollmentAssignmentImpactRead)
def enrollment_assignment_impact(
    payload: EnrollmentAssignmentImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def read(fresh: AccessContext) -> EnrollmentAssignmentImpactRead:
        authorize(
            bool({"assignments.write", "assignments.manage"} & fresh.permissions),
            "Dopad vyžaduje oprávnění k úkolům.",
        )
        request = EnrollmentTransferPreviewRequest.model_validate(
            payload.model_dump(exclude={"expected_preview_revision"})
        )
        school = SchoolDomainService(session, SCHOOL_RESOURCES[0])
        preview = calculate_preview(school, request)
        if preview.preview_revision != payload.expected_preview_revision:
            reject(
                "stale_preview",
                "Podklady se změnily; zkontroluj nový náhled přesunů.",
                expected_revision=payload.expected_preview_revision,
                current_revision=preview.preview_revision,
            )
        leaving: dict[UUID, set[tuple[UUID, date, date]]] = {}
        joining: dict[UUID, set[tuple[UUID, date, date]]] = {}
        for transfer in preview.rows:
            for group in transfer.leaving_groups:
                leaving.setdefault(group.group_id, set()).add(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
            for group in transfer.joining_groups:
                joining.setdefault(group.group_id, set()).add(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
        groups = set(leaving) | set(joining)
        table = current.repo.table("school_assignments")
        query = select(table).where(
            table.c.group_id.in_(groups), table.c.status == "published"
        )
        if "assignments.manage" not in fresh.permissions:
            query = query.where(table.c.created_by == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(table.c.due_at, table.c.id)
        ).mappings()
        impacts = []
        for row in rows:
            recipients = set(row["recipient_ids"])
            students = [
                EnrollmentAssignmentStudentImpact(
                    student_id=identity,
                    direction="leaving",
                    in_recipient_snapshot=str(identity) in recipients,
                    valid_from=start,
                    valid_to=end,
                )
                for identity, start, end in sorted(
                    leaving.get(row["group_id"], set()),
                    key=lambda item: (str(item[0]), item[1], item[2]),
                )
            ] + [
                EnrollmentAssignmentStudentImpact(
                    student_id=identity,
                    direction="joining",
                    in_recipient_snapshot=str(identity) in recipients,
                    valid_from=start,
                    valid_to=end,
                )
                for identity, start, end in sorted(
                    joining.get(row["group_id"], set()),
                    key=lambda item: (str(item[0]), item[1], item[2]),
                )
            ]
            impacts.append(
                EnrollmentAssignmentImpactItem(
                    assignment_id=row["id"],
                    title=row["title"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    due_at=row["due_at"],
                    students=students,
                )
            )
        return EnrollmentAssignmentImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            impact_revision=digest([row.model_dump(mode="json") for row in impacts]),
            scope="all_assignments"
            if "assignments.manage" in fresh.permissions
            else "own_assignments",
            total=len(impacts),
            offset=offset,
            limit=limit,
            assignments=impacts[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)


class AssignmentCreate(IdempotentCommand):
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    instructions: str = Field(min_length=1, max_length=30000)
    due_at: datetime
    allow_late: bool = False
    allow_resubmission: bool = True


class OwnSubmission(DomainRead):
    id: UUID
    student_id: UUID
    text: str
    attempt: int
    submitted_at: datetime
    late: bool
    feedback: str | None
    feedback_at: datetime | None
    workflow_status: Literal["submitted", "returned", "reviewed"] = "submitted"
    assignment_version_number: int = 1
    attempt_id: UUID | None = None
    attachment_ids: list[UUID] = Field(default_factory=list)
    legacy_attachment_ids: list[UUID] = Field(default_factory=list)


class AssignmentRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    title: str
    instructions: str
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    status: Literal["draft", "published", "withdrawn", "archived"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str
    current_version_number: int = 0
    group_name: str | None = None
    subject_name: str | None = None
    author_name: str | None = None
    own_submissions: list[OwnSubmission] = Field(default_factory=list)
    can_submit: bool = False
    own_workflow_state: (
        Literal["missing", "draft", "submitted", "returned", "reviewed"] | None
    ) = None


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return (
        "assignments.manage" in actor.permissions
        or "assignments.write" in actor.permissions
        and row["created_by"] == actor.user.id
    )


def validate_grade_attempt(
    repo: DomainRepository,
    actor: AccessContext,
    grade: dict[str, Any],
    attempt_id: UUID,
) -> bool:
    authorize(
        bool({"assignments.write", "assignments.manage"} & actor.permissions),
        "K odevzdané práci nemáš přístup.",
    )
    attempt = repo.one("assignment_attempts", id=attempt_id)
    submission = repo.one("assignment_submissions", id=attempt["submission_id"])
    assignment = repo.one("school_assignments", id=attempt["assignment_id"])
    authorize(editable(actor, assignment), "K odevzdané práci nemáš přístup.")
    require(
        submission["assignment_id"] == assignment["id"]
        and submission["student_id"] == grade["student_id"]
        and assignment["group_id"] == grade["group_id"]
        and assignment["subject_id"] == grade["subject_id"],
        "Pokus neodpovídá žákovi a výuce hodnocení.",
        reason="grade_assignment_attempt_mismatch",
    )
    return True


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def project_submissions(
    repo: DomainRepository, rows: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    if not rows:
        return []
    attempts_table = repo.table("assignment_attempts")
    links_table = repo.table("media_links")
    ids = {row["id"] for row in rows}
    latest = {row["id"]: row["attempt"] for row in rows}
    attempts = {
        row["submission_id"]: row["id"]
        for row in repo.db.execute(
            select(
                attempts_table.c.id,
                attempts_table.c.submission_id,
                attempts_table.c.number,
            ).where(attempts_table.c.submission_id.in_(ids))
        ).mappings()
        if row["number"] == latest[row["submission_id"]]
    }
    new_links: dict[UUID, list[UUID]] = {}
    legacy_links: dict[UUID, list[UUID]] = {}
    for link in repo.db.execute(
        select(
            links_table.c.source_type, links_table.c.source_id, links_table.c.file_id
        )
        .where(
            or_(
                and_(
                    links_table.c.source_type == "assignment_attempts",
                    links_table.c.source_id.in_(set(attempts.values())),
                ),
                and_(
                    links_table.c.source_type == "assignment_submissions",
                    links_table.c.source_id.in_(ids),
                ),
            )
        )
        .order_by(links_table.c.created_at, links_table.c.id)
    ).mappings():
        target = (
            new_links if link["source_type"] == "assignment_attempts" else legacy_links
        )
        target.setdefault(link["source_id"], []).append(link["file_id"])
    return [
        view(row)
        | {
            "attempt_id": attempts.get(row["id"]),
            "attachment_ids": new_links.get(attempts[row["id"]], [])
            if row["id"] in attempts
            else [],
            "legacy_attachment_ids": legacy_links.get(row["id"], []),
        }
        for row in rows
    ]


def assignment_version(
    assignment: SchoolAssignment, actor_id: UUID
) -> AssignmentVersion:
    return AssignmentVersion(
        assignment_id=assignment.id,
        number=assignment.current_version_number,
        title=assignment.title,
        instructions=assignment.instructions,
        due_at=assignment.due_at,
        allow_late=assignment.allow_late,
        allow_resubmission=assignment.allow_resubmission,
        created_by=actor_id,
    )


@router.post("", response_model=AssignmentRead, status_code=201)
def create(
    payload: AssignmentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            teaches_group(
                current.repo,
                fresh,
                payload.group_id,
                school_today(current.repo),
                payload.subject_id,
            )
            or "assignments.manage" in fresh.permissions,
            "Zadání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    school_today(current.repo),
                    payload.subject_id,
                )
                or "assignments.manage" in fresh.permissions,
                "Zadání patří jiné výuce.",
            )
            current.repo.one("subjects", id=payload.subject_id)
            require(
                payload.due_at.tzinfo is not None
                and instant(payload.due_at) > utcnow(),
                "Termín odevzdání musí obsahovat časové pásmo a být v budoucnosti.",
                reason="assignment_deadline_invalid",
            )
            entity = SchoolAssignment(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.created", entity)
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.create",
            None,
            lambda: AssignmentRead.model_validate(apply()).model_dump(mode="json"),
        )

    return current.transaction(actor, "assignments.write", action)


@router.post("/{assignment_id}/publish", response_model=AssignmentRead)
def publish(
    assignment_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(entity.status == "draft", "Úkol je již zveřejněný.")
            recipients = group_students(
                current.repo, entity.group_id, school_today(current.repo)
            )
            require(bool(recipients), "Skupina nemá známé příjemce.")
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status = "published"
            entity.current_version_number = 1
            entity.published_at = utcnow()
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.add(assignment_version(entity, fresh.user.id))
            current.repo.flush()
            audit(current, fresh, "assignments.published", entity, old)
            emit(
                current.repo,
                key="assignments:published:" + str(entity.id),
                event_type="assignments.published",
                source_type="school_assignments",
                source_id=str(entity.id),
                parameters={"assignment_id": str(entity.id)},
                recipients=notification_recipients(
                    current.repo, entity.model_dump(), recipients
                ),
            )
            run_hooks(
                "communication.context_published",
                current.repo,
                fresh,
                "school_assignments",
                entity.id,
            )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.publish", assignment_id, apply
        )

    return current.transaction(actor, "assignments.write", action)


class AssignmentVersionRead(DomainRead):
    id: UUID
    assignment_id: UUID
    number: int
    title: str
    instructions: str
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    created_by: UUID
    created_by_name: str
    created_at: datetime


@router.get("/{assignment_id}/versions/{number}", response_model=AssignmentVersionRead)
def get_assignment_version(
    assignment_id: UUID,
    number: int,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            code
            for code in ("assignments.read", "assignments.write", "assignments.manage")
            if code in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> dict[str, Any]:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and record_recipient_allowed(current.repo, fresh, assignment),
            "K úkolu nemáš přístup.",
        )
        version = current.repo.one(
            "assignment_versions", assignment_id=assignment_id, number=number
        )
        author = current.repo.one("users", id=version["created_by"])
        name = (
            author["display_name"]
            or " ".join(
                part for part in (author["first_name"], author["last_name"]) if part
            )
            or author["username"]
        )
        return version | {"created_by_name": name}

    return current.transaction(actor, permission, read)


class AssignmentUpdate(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    instructions: str = Field(min_length=1, max_length=30000)
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    reason: str | None = Field(default=None, max_length=10000)


@router.patch("/{assignment_id}", response_model=AssignmentRead)
def update_assignment(
    assignment_id: UUID,
    payload: AssignmentUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(
                entity.status in {"draft", "published"},
                "Tento úkol již nelze upravit.",
                reason="assignment_update_unavailable",
            )
            if entity.status == "published":
                require(
                    payload.reason is not None,
                    "Oprava zveřejněného úkolu vyžaduje důvod.",
                    reason="assignment_update_reason_required",
                )
            require(
                instant(payload.due_at) == instant(entity.due_at)
                or instant(payload.due_at) > utcnow(),
                "Nový termín musí být v budoucnosti.",
                reason="assignment_deadline_invalid",
            )
            entity.title = payload.title
            entity.instructions = payload.instructions
            entity.due_at = payload.due_at
            entity.allow_late = payload.allow_late
            entity.allow_resubmission = payload.allow_resubmission
            entity.updated_at = utcnow()
            if entity.status == "published":
                entity.current_version_number += 1
                current.repo.add(assignment_version(entity, fresh.user.id))
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "assignments.updated",
                "school_assignments",
                str(entity.id),
                before=old,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            if entity.status == "published":
                emit(
                    current.repo,
                    key="assignments:updated:"
                    + str(fresh.user.id)
                    + ":"
                    + str(payload.command_id),
                    event_type="assignments.updated",
                    source_type="school_assignments",
                    source_id=str(entity.id),
                    parameters={"assignment_id": str(entity.id)},
                    recipients=notification_recipients(
                        current.repo,
                        entity.model_dump(),
                        {UUID(identity) for identity in entity.recipient_ids},
                    ),
                )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.update", assignment_id, apply
        )

    return current.transaction(actor, permission, action)


class AssignmentLifecycle(RevisionCommand):
    decision: Literal["withdraw", "archive"]
    reason: str = Field(min_length=1, max_length=10000)


@router.post("/{assignment_id}/lifecycle", response_model=AssignmentRead)
def assignment_lifecycle(
    assignment_id: UUID,
    payload: AssignmentLifecycle,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(
                entity.status == "published"
                if payload.decision == "withdraw"
                else entity.status in {"published", "withdrawn"},
                "Tento přechod stavu není povolen.",
                reason="assignment_lifecycle_invalid",
            )
            entity.status = (
                "withdrawn" if payload.decision == "withdraw" else "archived"
            )
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "assignments.lifecycle_changed",
                "school_assignments",
                str(entity.id),
                before={"status": old["status"]},
                after={"status": entity.status, "reason": payload.reason},
                operation="updated",
            )
            emit(
                current.repo,
                key="assignments:lifecycle:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.withdrawn"
                if payload.decision == "withdraw"
                else "assignments.archived",
                source_type="school_assignments",
                source_id=str(entity.id),
                parameters={"assignment_id": str(entity.id)},
                recipients=notification_recipients(
                    current.repo,
                    entity.model_dump(),
                    {UUID(identity) for identity in entity.recipient_ids},
                ),
            )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.lifecycle", assignment_id, apply
        )

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[AssignmentRead])
def assignments(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        audience = SchoolAudience(current.repo, fresh)
        table = current.repo.table("school_assignments")
        candidate_students = (
            {fresh.user.id}
            if fresh.context_type == "student"
            else audience.access.students()
            if audience.access is not None
            else set()
        )
        manager_scope = (
            true()
            if "assignments.manage" in fresh.permissions
            else table.c.created_by == fresh.user.id
            if "assignments.write" in fresh.permissions
            else false()
        )
        recipient_scope = and_(
            table.c.status.in_(["published", "withdrawn", "archived"]),
            or_(
                false(),
                *[
                    table.c.recipient_ids.contains([str(identity)])
                    for identity in candidate_students
                ],
            ),
        )
        query = (
            select(table)
            .where(or_(manager_scope, recipient_scope))
            .order_by(table.c.created_at.desc(), table.c.id.desc())
        )
        visible: list[dict[str, Any]] = []
        cursor = 0
        matched = 0
        while len(visible) < limit:
            batch = [
                dict(row)
                for row in current.repo.db.execute(
                    query.offset(cursor).limit(100)
                ).mappings()
            ]
            if not batch:
                break
            for row in batch:
                if not (
                    editable(fresh, row)
                    or row["status"] in {"published", "withdrawn", "archived"}
                    and audience.recipient_allowed(row)
                ):
                    continue
                if matched >= offset:
                    visible.append(row)
                    if len(visible) >= limit:
                        break
                matched += 1
            cursor += len(batch)
            if len(batch) < 100:
                break
        if not visible:
            return []
        group_table = current.repo.table("teaching_groups")
        subject_table = current.repo.table("subjects")
        user_table = current.repo.table("users")
        groups = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(group_table.c.id, group_table.c.name).where(
                    group_table.c.id.in_({r["group_id"] for r in visible})
                )
            )
        }
        subjects = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(subject_table.c.id, subject_table.c.name).where(
                    subject_table.c.id.in_({r["subject_id"] for r in visible})
                )
            )
        }
        authors = {
            row["id"]: row
            for row in current.repo.db.execute(
                select(
                    user_table.c.id,
                    user_table.c.display_name,
                    user_table.c.first_name,
                    user_table.c.last_name,
                    user_table.c.username,
                ).where(user_table.c.id.in_({r["created_by"] for r in visible}))
            ).mappings()
        }
        eligible_by_assignment = {
            row["id"]: audience.students(row) & {UUID(i) for i in row["recipient_ids"]}
            for row in visible
        }
        eligible_students = set().union(*eligible_by_assignment.values())
        draft_assignment_ids: set[UUID] = set()
        if fresh.context_type == "student":
            drafts = current.repo.table("assignment_drafts")
            draft_assignment_ids = set(
                current.repo.db.execute(
                    select(drafts.c.assignment_id).where(
                        drafts.c.student_id == fresh.user.id,
                        drafts.c.assignment_id.in_(eligible_by_assignment),
                    )
                ).scalars()
            )
        submissions_by_assignment: dict[UUID, list[dict[str, Any]]] = {}
        if eligible_students:
            submissions_table = current.repo.table("assignment_submissions")
            for submission in current.repo.db.execute(
                select(submissions_table).where(
                    submissions_table.c.assignment_id.in_(eligible_by_assignment),
                    submissions_table.c.student_id.in_(eligible_students),
                )
            ).mappings():
                if (
                    submission["student_id"]
                    in eligible_by_assignment[submission["assignment_id"]]
                ):
                    submissions_by_assignment.setdefault(
                        submission["assignment_id"], []
                    ).append(dict(submission))
        projected = project_submissions(
            current.repo,
            [row for group in submissions_by_assignment.values() for row in group],
        )
        submissions_by_assignment = {}
        for projected_submission in projected:
            submissions_by_assignment.setdefault(
                projected_submission["assignment_id"], []
            ).append(projected_submission)
        output = []
        for row in visible:
            eligible = eligible_by_assignment[row["id"]]
            own = submissions_by_assignment.get(row["id"], [])
            can_submit = (
                fresh.context_type == "student"
                and "assignments.submit" in fresh.permissions
                and fresh.user.id in eligible
                and row["status"] == "published"
                and (row["allow_late"] or utcnow() <= instant(row["due_at"]))
                and (
                    row["allow_resubmission"]
                    or not own
                    or own[0]["workflow_status"] == "returned"
                )
            )
            author = authors[row["created_by"]]
            author_name = (
                author["display_name"]
                or " ".join(
                    part for part in (author["first_name"], author["last_name"]) if part
                )
                or author["username"]
            )
            output.append(
                view(row)
                | {
                    "group_name": groups[row["group_id"]],
                    "subject_name": subjects[row["subject_id"]],
                    "author_name": author_name,
                    "own_submissions": own,
                    "can_submit": can_submit,
                    "own_workflow_state": (
                        "draft"
                        if row["id"] in draft_assignment_ids
                        else own[0]["workflow_status"]
                        if own
                        else "missing"
                    )
                    if fresh.context_type == "student" and fresh.user.id in eligible
                    else None,
                }
            )
        return output

    return current.transaction(actor, permission, read)


class SubmitAssignment(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"file_ids"})
    text: str = Field(default="", max_length=50000)
    file_ids: list[UUID] = Field(default_factory=list, max_length=20)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class SaveAssignmentDraft(IdempotentCommand):
    text: str = Field(default="", max_length=50000)
    expected_revision: str | None = Field(default=None, max_length=128)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class AssignmentDraftRead(DomainRead):
    id: UUID
    assignment_id: UUID
    text: str
    updated_at: datetime
    revision: str


@router.get("/{assignment_id}/draft", response_model=AssignmentDraftRead | None)
def get_draft(
    assignment_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and assignment["status"] in {"published", "withdrawn", "archived"}
            and str(fresh.user.id) in assignment["recipient_ids"],
            "Úkol nebyl zadán přihlášenému žákovi.",
        )
        rows = current.repo.rows(
            "assignment_drafts", assignment_id=assignment_id, student_id=fresh.user.id
        )
        return view(rows[0]) if rows else None

    return current.transaction(actor, "assignments.submit", read)


@router.put("/{assignment_id}/draft", response_model=AssignmentDraftRead)
def save_draft(
    assignment_id: UUID,
    payload: SaveAssignmentDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and assignment["status"] == "published"
            and str(fresh.user.id) in assignment["recipient_ids"],
            "Úkol nebyl zadán přihlášenému žákovi.",
        )

        def apply() -> dict[str, Any]:
            assignment = current.repo.one("school_assignments", id=assignment_id)
            authorize(
                fresh.context_type == "student"
                and assignment["status"] == "published"
                and str(fresh.user.id) in assignment["recipient_ids"],
                "Úkol nebyl zadán přihlášenému žákovi.",
            )
            require(
                assignment["allow_late"] or utcnow() <= instant(assignment["due_at"]),
                "Termín odevzdání již uplynul.",
                reason="assignment_deadline_passed",
            )
            submitted = current.repo.rows(
                "assignment_submissions",
                assignment_id=assignment_id,
                student_id=fresh.user.id,
            )
            require(
                not submitted
                or assignment["allow_resubmission"]
                or submitted[0]["workflow_status"] == "returned",
                "Opakované odevzdání není povolené.",
                reason="assignment_resubmission_disabled",
            )
            rows = current.repo.rows(
                "assignment_drafts",
                assignment_id=assignment_id,
                student_id=fresh.user.id,
            )
            if rows:
                revision = record_revision(rows[0])
                if payload.expected_revision != revision:
                    reject(
                        "stale_revision",
                        "Rozepsaná práce se změnila.",
                        current_revision=revision,
                    )
                entity = current.repo.entity(AssignmentDraft, {"id": rows[0]["id"]})
                entity.text = payload.text
                entity.updated_at = utcnow()
            else:
                require(
                    payload.expected_revision is None,
                    "Rozepsaná práce neexistuje.",
                    reason="assignment_draft_missing",
                )
                entity = AssignmentDraft(
                    assignment_id=assignment_id,
                    student_id=fresh.user.id,
                    text=payload.text,
                )
            current.repo.add(entity)
            current.repo.flush()
            row = entity.model_dump()
            current.access.repo.audit(
                fresh,
                "assignments.draft_saved",
                "assignment_drafts",
                str(entity.id),
                before={"revision": record_revision(rows[0])} if rows else None,
                after={
                    "assignment_id": str(assignment_id),
                    "revision": record_revision(row),
                },
                operation="updated" if rows else "created",
            )
            return AssignmentDraftRead.model_validate(view(row)).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.draft", assignment_id, apply
        )

    return current.transaction(actor, "assignments.submit", action)


class SubmissionRead(DomainRead):
    id: UUID
    assignment_id: UUID
    student_id: UUID
    text: str
    attempt: int
    submitted_at: datetime
    late: bool
    feedback: str | None
    feedback_by: UUID | None
    feedback_at: datetime | None
    revision: str
    workflow_status: Literal["submitted", "returned", "reviewed"] = "submitted"
    assignment_version_number: int = 1
    attempt_id: UUID | None = None
    attachment_ids: list[UUID] = Field(default_factory=list)
    legacy_attachment_ids: list[UUID] = Field(default_factory=list)


class AssignmentProgressStudent(DomainRead):
    student_id: UUID
    student_name: str | None
    state: Literal["missing", "submitted", "returned", "reviewed"]
    submission_id: UUID | None
    attempt: int | None
    attempt_id: UUID | None = None
    assignment_version_number: int | None
    submitted_at: datetime | None
    late: bool | None
    revision: str | None
    next_action: Literal[
        "await_submission", "review_submission", "await_revision", "completed", "closed"
    ]
    can_return: bool
    can_give_feedback: bool


class AssignmentProgress(DomainRead):
    assignment_id: UUID
    expected_count: int
    submitted_count: int
    matched_count: int
    offset: int
    limit: int
    students: list[AssignmentProgressStudent]


@router.get("/{assignment_id}/progress", response_model=AssignmentProgress)
def progress(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    state: Literal["missing", "submitted", "returned", "reviewed"] | None = None,
    late: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def read(fresh: AccessContext) -> AssignmentProgress:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(editable(fresh, assignment), "Přehled patří autorovi úkolu.")
        expected = {UUID(identity) for identity in assignment["recipient_ids"]}
        submissions = {
            row["student_id"]: row
            for row in current.repo.rows(
                "assignment_submissions", assignment_id=assignment_id
            )
            if row["student_id"] in expected
        }
        users = current.repo.table("users")
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_(expected))
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        selected = sorted(
            (
                identity
                for identity in expected
                if (
                    state is None
                    or (
                        "missing"
                        if identity not in submissions
                        else submissions[identity]["workflow_status"]
                    )
                    == state
                )
                and (
                    late is None
                    or identity in submissions
                    and submissions[identity]["late"] == late
                )
            ),
            key=lambda identity: (names.get(identity) or "", str(identity)),
        )
        page = selected[offset : offset + limit]
        projected = {
            row["student_id"]: row
            for row in project_submissions(
                current.repo,
                [submissions[identity] for identity in page if identity in submissions],
            )
        }
        result = []
        receives_submissions = assignment["status"] == "published" and (
            assignment["allow_late"] or utcnow() <= instant(assignment["due_at"])
        )
        for identity in page:
            submission = submissions.get(identity)
            row_state: Literal["missing", "submitted", "returned", "reviewed"] = (
                "missing" if submission is None else submission["workflow_status"]
            )
            next_action: Literal[
                "await_submission",
                "review_submission",
                "await_revision",
                "completed",
                "closed",
            ]
            if row_state == "submitted":
                next_action = "review_submission"
            elif row_state == "reviewed":
                next_action = "completed"
            elif not receives_submissions:
                next_action = "closed"
            elif row_state == "returned":
                next_action = "await_revision"
            else:
                next_action = "await_submission"
            result.append(
                AssignmentProgressStudent(
                    student_id=identity,
                    student_name=names.get(identity),
                    state=row_state,
                    submission_id=submission["id"] if submission else None,
                    attempt=submission["attempt"] if submission else None,
                    attempt_id=projected[identity]["attempt_id"]
                    if submission
                    else None,
                    assignment_version_number=submission["assignment_version_number"]
                    if submission
                    else None,
                    submitted_at=submission["submitted_at"] if submission else None,
                    late=submission["late"] if submission else None,
                    revision=record_revision(submission) if submission else None,
                    next_action=next_action,
                    can_return=bool(
                        submission
                        and row_state in {"submitted", "reviewed"}
                        and assignment["status"] == "published"
                    ),
                    can_give_feedback=submission is not None,
                )
            )
        return AssignmentProgress(
            assignment_id=assignment_id,
            expected_count=len(expected),
            submitted_count=len(submissions),
            matched_count=len(selected),
            offset=offset,
            limit=limit,
            students=result,
        )

    return current.transaction(actor, permission, read)


@router.post(
    "/{assignment_id}/submissions", response_model=SubmissionRead, status_code=201
)
def submit(
    assignment_id: UUID,
    payload: SubmitAssignment,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current_assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and current_assignment["status"] == "published"
            and str(fresh.user.id) in current_assignment["recipient_ids"],
            "Úkol nebyl zadán přihlášenému žákovi.",
        )

        def apply() -> dict[str, Any]:
            assignment = current.repo.one("school_assignments", id=assignment_id)
            authorize(
                fresh.context_type == "student"
                and assignment["status"] == "published"
                and str(fresh.user.id) in assignment["recipient_ids"],
                "Úkol nebyl zadán přihlášenému žákovi.",
            )
            require(
                bool(payload.text.strip()) or bool(payload.file_ids),
                "Odevzdání musí obsahovat text nebo soubor.",
                reason="assignment_submission_empty",
            )
            require(
                len(set(payload.file_ids)) == len(payload.file_ids),
                "Soubor je uveden vícekrát.",
                reason="assignment_attachment_duplicate",
            )
            if payload.file_ids:
                current.access.require(fresh, "profile.self.update")
                for identity in payload.file_ids:
                    file = current.repo.one("media_files", id=identity)
                    authorize(
                        file["uploaded_by"] == fresh.user.id,
                        "Soubor patří jinému uživateli.",
                    )
                    authorize(
                        instant(file["expires_at"]) > utcnow()
                        or bool(current.repo.rows("media_links", file_id=identity)),
                        "Platnost dočasného souboru vypršela.",
                    )
            late = utcnow() > instant(assignment["due_at"])
            require(
                not late or assignment["allow_late"], "Termín odevzdání již uplynul."
            )
            old = current.repo.rows(
                "assignment_submissions",
                assignment_id=assignment_id,
                student_id=fresh.user.id,
            )
            require(
                not old
                or assignment["allow_resubmission"]
                or old[0]["workflow_status"] == "returned",
                "Opakované odevzdání není povolené.",
            )
            entity = (
                current.repo.entity(AssignmentSubmission, {"id": old[0]["id"]})
                if old
                else AssignmentSubmission(
                    assignment_id=assignment_id,
                    student_id=fresh.user.id,
                    text=payload.text,
                )
            )
            if old:
                current.repo.add(
                    SubmissionRevision(
                        submission_id=entity.id, data=entity.model_dump(mode="json")
                    )
                )
                entity.attempt += 1
            entity.text = payload.text
            entity.submitted_at = utcnow()
            entity.late = late
            entity.assignment_version_number = assignment["current_version_number"]
            entity.workflow_status = "submitted"
            entity.feedback = None
            entity.feedback_by = None
            entity.feedback_at = None
            current.repo.add(entity)
            current.repo.flush()
            attempt = AssignmentAttempt(
                submission_id=entity.id,
                assignment_id=assignment_id,
                number=entity.attempt,
                assignment_version_number=entity.assignment_version_number,
                text=entity.text,
                submitted_at=entity.submitted_at,
                late=entity.late,
            )
            current.repo.add(attempt)
            current.repo.flush()
            for draft in current.repo.rows(
                "assignment_drafts",
                assignment_id=assignment_id,
                student_id=fresh.user.id,
            ):
                current.repo.remove(
                    current.repo.entity(AssignmentDraft, {"id": draft["id"]})
                )
            for identity in payload.file_ids:
                link = MediaLink(
                    file_id=identity,
                    source_type="assignment_attempts",
                    source_id=attempt.id,
                    created_by=fresh.user.id,
                )
                current.repo.add(link)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "media.attached",
                    "media_links",
                    str(link.id),
                    after=link.model_dump(mode="json"),
                    operation="created",
                )
            audit(
                current, fresh, "assignments.submitted", entity, old[0] if old else None
            )
            legacy = current.repo.rows(
                "media_links", source_type="assignment_submissions", source_id=entity.id
            )
            return SubmissionRead.model_validate(
                view(entity.model_dump())
                | {
                    "attempt_id": attempt.id,
                    "attachment_ids": payload.file_ids,
                    "legacy_attachment_ids": [row["file_id"] for row in legacy],
                }
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.submit", assignment_id, apply
        )

    return current.transaction(actor, "assignments.submit", action)


@router.get("/{assignment_id}/submissions", response_model=list[SubmissionRead])
def submissions(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        students = record_students(current.repo, fresh, assignment)
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and record_recipient_allowed(current.repo, fresh, assignment),
            "K úkolu nemáš přístup.",
        )
        rows = [
            r
            for r in sorted(
                current.repo.rows(
                    "assignment_submissions", assignment_id=assignment_id
                ),
                key=lambda r: (r["submitted_at"], str(r["id"])),
            )
            if editable(fresh, assignment) or r["student_id"] in students
        ][offset : offset + limit]
        return project_submissions(current.repo, rows)

    return current.transaction(actor, permission, read)


class Feedback(RevisionCommand):
    feedback: str = Field(min_length=1, max_length=20000)


@router.post("/submissions/{submission_id}/return", response_model=SubmissionRead)
def return_submission(
    submission_id: UUID,
    payload: Feedback,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        authorize(
            editable(
                fresh,
                current.repo.one("school_assignments", id=submission["assignment_id"]),
            ),
            "Odevzdání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AssignmentSubmission, {"id": submission_id})
            old = entity.model_dump()
            assignment = current.repo.one("school_assignments", id=entity.assignment_id)
            authorize(editable(fresh, assignment), "Odevzdání patří jiné výuce.")
            check_revision(payload, old)
            require(
                entity.workflow_status in {"submitted", "reviewed"}
                and assignment["status"] == "published",
                "Tuto práci nelze vrátit k dopracování.",
                reason="assignment_return_invalid",
            )
            current.repo.add(
                SubmissionRevision(
                    submission_id=entity.id, data=entity.model_dump(mode="json")
                )
            )
            entity.feedback = payload.feedback
            entity.feedback_by = fresh.user.id
            entity.feedback_at = utcnow()
            entity.workflow_status = "returned"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.returned", entity, old)
            emit(
                current.repo,
                key="assignments:returned:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.returned",
                source_type="assignment_submissions",
                source_id=str(entity.id),
                parameters={
                    "assignment_id": str(entity.assignment_id),
                    "submission_id": str(entity.id),
                },
                recipients=notification_recipients(
                    current.repo, assignment, {entity.student_id}
                ),
            )
            return SubmissionRead.model_validate(
                project_submissions(current.repo, [entity.model_dump()])[0]
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.return", submission_id, apply
        )

    return current.transaction(actor, permission, action)


@router.post("/submissions/{submission_id}/feedback", response_model=SubmissionRead)
def feedback(
    submission_id: UUID,
    payload: Feedback,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        authorize(
            editable(
                fresh,
                current.repo.one("school_assignments", id=submission["assignment_id"]),
            ),
            "Odevzdání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AssignmentSubmission, {"id": submission_id})
            old = entity.model_dump()
            assignment = current.repo.one("school_assignments", id=entity.assignment_id)
            authorize(editable(fresh, assignment), "Odevzdání patří jiné výuce.")
            check_revision(payload, old)
            current.repo.add(
                SubmissionRevision(
                    submission_id=entity.id, data=entity.model_dump(mode="json")
                )
            )
            entity.feedback = payload.feedback
            entity.feedback_by = fresh.user.id
            entity.feedback_at = utcnow()
            entity.workflow_status = "reviewed"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.feedback_recorded", entity, old)
            emit(
                current.repo,
                key="assignments:feedback:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.feedback",
                source_type="assignment_submissions",
                source_id=str(entity.id),
                parameters={
                    "assignment_id": str(entity.assignment_id),
                    "submission_id": str(entity.id),
                },
                recipients=notification_recipients(
                    current.repo, assignment, {entity.student_id}
                ),
            )
            return SubmissionRead.model_validate(
                project_submissions(current.repo, [entity.model_dump()])[0]
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.feedback", submission_id, apply
        )

    return current.transaction(actor, "assignments.write", action)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type == "activity_versions":
        from .activities.router import media_authorize as authorize_activity

        return authorize_activity(repo, actor, source_type, source_id, write)
    if source_type not in {
        "school_assignments",
        "assignment_submissions",
        "assignment_attempts",
    }:
        return None
    if (
        not {
            "assignments.read",
            "assignments.write",
            "assignments.submit",
            "assignments.manage",
        }
        & actor.permissions
    ):
        return False
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    row = rows[0]
    if source_type == "assignment_attempts":
        if write:
            return False
        submission = repo.one("assignment_submissions", id=row["submission_id"])
        assignment = repo.one("school_assignments", id=submission["assignment_id"])
        return editable(actor, assignment) or (
            assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"] in record_students(repo, actor, assignment)
        )
    assignment = (
        row
        if source_type == "school_assignments"
        else repo.one("school_assignments", id=row["assignment_id"])
    )
    if editable(actor, assignment):
        return True
    if assignment["status"] not in {"published", "withdrawn", "archived"}:
        return False
    if source_type == "assignment_submissions":
        if write and assignment["status"] != "published":
            return False
        return (
            row["student_id"] == actor.user.id
            if write
            else row["student_id"] in record_students(repo, actor, assignment)
        )
    return not write and record_recipient_allowed(repo, actor, assignment)


class SubmissionHistoryRead(DomainRead):
    id: UUID
    submission_id: UUID
    data: dict[str, Any]
    created_at: datetime
    student_id: UUID
    student_name: str


class AssignmentAttemptRead(DomainRead):
    id: UUID
    submission_id: UUID
    assignment_id: UUID
    number: int
    assignment_version_number: int
    text: str
    submitted_at: datetime
    late: bool
    attachment_ids: list[UUID]


class AssignmentAttemptGradesRead(DomainRead):
    attempt_id: UUID
    available: bool
    grade_ids: list[UUID]


@router.get("/attempts/{attempt_id}/grades", response_model=AssignmentAttemptGradesRead)
def assignment_attempt_grades(
    attempt_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def read(fresh: AccessContext) -> AssignmentAttemptGradesRead:
        attempt = current.repo.one("assignment_attempts", id=attempt_id)
        assignment = current.repo.one("school_assignments", id=attempt["assignment_id"])
        authorize(editable(fresh, assignment), "K pokusu nemáš přístup.")
        sources = hook_results(
            "assignments.attempt_grade_links", current.repo, fresh, attempt_id
        )
        return AssignmentAttemptGradesRead(
            attempt_id=attempt_id,
            available=bool(sources) and all(source["available"] for source in sources),
            grade_ids=sorted(
                {grade_id for source in sources for grade_id in source["grade_ids"]},
                key=str,
            ),
        )

    return current.transaction(actor, permission, read)


@router.get(
    "/submissions/{submission_id}/attempts", response_model=list[AssignmentAttemptRead]
)
def submission_attempts(
    submission_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            code
            for code in (
                "assignments.read",
                "assignments.submit",
                "assignments.write",
                "assignments.manage",
            )
            if code in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        assignment = current.repo.one(
            "school_assignments", id=submission["assignment_id"]
        )
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"]
            in record_students(current.repo, fresh, assignment),
            "K pokusům nemáš přístup.",
        )
        rows = sorted(
            current.repo.rows("assignment_attempts", submission_id=submission_id),
            key=lambda row: row["number"],
        )[offset : offset + limit]
        links = current.repo.table("media_links")
        attachments: dict[UUID, list[UUID]] = {}
        for link in current.repo.db.execute(
            select(links.c.source_id, links.c.file_id)
            .where(
                links.c.source_type == "assignment_attempts",
                links.c.source_id.in_([row["id"] for row in rows]),
            )
            .order_by(links.c.created_at, links.c.id)
        ):
            attachments.setdefault(link.source_id, []).append(link.file_id)
        return [
            row | {"attachment_ids": attachments.get(row["id"], [])} for row in rows
        ]

    return current.transaction(actor, permission, read)


@router.get(
    "/submissions/{submission_id}/history", response_model=list[SubmissionHistoryRead]
)
def submission_history(
    submission_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        assignment = current.repo.one(
            "school_assignments", id=submission["assignment_id"]
        )
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"]
            in record_students(current.repo, fresh, assignment),
            "K historii odevzdání nemáš přístup.",
        )
        rows = sorted(
            current.repo.rows("submission_revisions", submission_id=submission_id),
            key=lambda r: (r["created_at"], str(r["id"])),
        )[offset : offset + limit]
        student = current.repo.one("users", id=submission["student_id"])
        name = (
            student["display_name"]
            or " ".join(
                part for part in (student["first_name"], student["last_name"]) if part
            )
            or student["username"]
        )
        return [
            row
            | {
                "student_id": submission["student_id"],
                "student_name": name,
                "data": {
                    "assignment_version_number": 1,
                    "workflow_status": "reviewed"
                    if row["data"].get("feedback_at")
                    else "submitted",
                }
                | row["data"],
            }
            for row in rows
        ]

    return current.transaction(actor, permission, read)
