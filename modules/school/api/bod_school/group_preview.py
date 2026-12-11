from datetime import datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.operations.models import OperationPlan
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query

from .domain_service import SchoolDomainService
from .repository import group_candidates
from .resources import RESOURCES
from .schemas import CreateGroupFromFilter, FilteredGroupResult, GroupCandidate

router = APIRouter(
    prefix="/school",
    tags=["school group previews"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class GroupPreview(DomainRead):
    id: UUID
    revision: str
    expires_at: datetime
    total: int
    candidates: list[GroupCandidate]
    offset: int
    limit: int


def selection_revision(current: SchoolDomainService) -> str:
    return digest(
        {
            name: sorted(current.repo.rows(name), key=digest)
            for name in (
                "users",
                "user_roles",
                "role_school_scopes",
                "classes",
                "class_enrollments",
                "school_years",
                "teaching_groups",
                "teaching_group_memberships",
                "group_divisions",
                "study_fields",
                "specializations",
                "school_import_identities",
            )
        }
    )


@router.post(
    "/teaching-groups/filter-previews", response_model=GroupPreview, status_code=201
)
def create_preview(
    payload: CreateGroupFromFilter,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(
        session, next(r for r in RESOURCES if r.name == "teaching_groups")
    )

    def action(fresh: AccessContext) -> GroupPreview:
        data = payload.group.model_dump()
        current.validate(data, None, fresh)
        selection = group_candidates(
            current.repo, data | {"id": uuid4()}, payload.filters
        )
        require(bool(selection), "Filtru neodpovídají žádní žáci.")
        plan = OperationPlan(
            kind="school.group_filter",
            created_by=fresh.user.id,
            revision=selection_revision(current),
            data={
                "request": payload.model_dump(mode="json"),
                "student_ids": sorted(str(r["student_id"]) for r in selection),
            },
            expires_at=utcnow() + timedelta(minutes=15),
        )
        current.repo.add(plan)
        current.repo.flush()
        return GroupPreview(
            id=plan.id,
            revision=plan.revision,
            expires_at=plan.expires_at,
            total=len(selection),
            candidates=[
                GroupCandidate.model_validate(r)
                for r in selection[offset : offset + limit]
            ],
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "school.manage", action)


@router.get(
    "/teaching-groups/filter-previews/{preview_id}", response_model=GroupPreview
)
def read_preview(
    preview_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> GroupPreview:
        plan = current.repo.one("core_operation_plans", id=preview_id)
        authorize(
            plan["created_by"] == fresh.user.id
            and plan["kind"] == "school.group_filter",
            "Náhled není dostupný.",
        )
        if (
            selection_revision(current) != plan["revision"]
            or instant(plan["expires_at"]) <= utcnow()
        ):
            reject("stale_preview", "Výběr se změnil nebo vypršela platnost náhledu.")
        payload = CreateGroupFromFilter.model_validate(plan["data"]["request"])
        candidates = group_candidates(
            current.repo, payload.group.model_dump() | {"id": uuid4()}, payload.filters
        )
        return GroupPreview(
            id=preview_id,
            revision=plan["revision"],
            expires_at=plan["expires_at"],
            total=len(candidates),
            candidates=[
                GroupCandidate.model_validate(r)
                for r in candidates[offset : offset + limit]
            ],
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "school.manage", read)


@router.post(
    "/teaching-groups/filter-previews/{preview_id}/confirm",
    response_model=FilteredGroupResult,
    status_code=201,
)
def confirm(
    preview_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    resource = next(r for r in RESOURCES if r.name == "teaching_group_memberships")
    current = SchoolDomainService(session, resource)

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            plan = current.repo.entity(OperationPlan, {"id": preview_id})
            authorize(
                plan.created_by == fresh.user.id and plan.kind == "school.group_filter",
                "Náhled není dostupný.",
            )
            require(plan.status == "preview", "Náhled byl již potvrzen.")
            revision = selection_revision(current)
            if (
                plan.revision != revision
                or payload.expected_revision != revision
                or instant(plan.expires_at) <= utcnow()
            ):
                reject(
                    "stale_preview",
                    "Před potvrzením proveď nový náhled.",
                    current_revision=revision,
                    expected_revision=payload.expected_revision,
                )
            request = CreateGroupFromFilter.model_validate(plan.data["request"])
            # obe mutace probiha ji pod jedinou transakci a stejnym skolnim zamkem
            from .models import TeachingGroups

            groups = SchoolDomainService(
                session, next(r for r in RESOURCES if r.name == "teaching_groups")
            )
            data = request.group.model_dump()
            groups.validate(data, None, fresh)
            group = TeachingGroups.model_validate(data)
            current.repo.add(group)
            current.repo.flush()
            groups.after_write(group.model_dump(), None, fresh)
            groups.audit(fresh, group, "created", None)
            result = current._populate_filtered_group(
                group.model_dump(), request, fresh
            )
            plan.status = "completed"
            plan.completed_at = utcnow()
            current.repo.add(plan)
            current.repo.flush()
            return FilteredGroupResult.model_validate(result).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "school.group_filter", preview_id, apply
        )

    return current.transaction(actor, "school.manage", action)
