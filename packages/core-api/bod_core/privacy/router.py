from typing import Any

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import audit_snapshot, require
from bod_core.domain.workflows import check_revision
from bod_core.operations.service import execute
from bod_core.users.models import utcnow

from .models import DataPolicy
from .schemas import PolicyRead, PolicyWrite
from .service import policy_view, service

DATASETS = {
    "users.identity",
    "users.contacts",
    "users.gender",
    "school.enrollments",
    "school.teacher_qualifications",
    "school.student_access_contexts",
    "school.parent_relationships",
    "school.group_memberships",
    "timetable.inputs_and_snapshots",
    "classbook.lessons",
    "classbook.attendance",
    "classbook.excuse_requests",
    "communication.messages",
    "grading.grades",
    "assignments.submissions",
    "calendar.events",
    "reservations.records",
    "forms.responses",
    "core.media",
    "core.notifications",
    "core.audit",
    "core.import_plans",
}

router = domain_router("/admin/data-policies", "data policies")


@router.get(
    "",
    response_model=list[PolicyRead],
    description="Čtení pro audit.read, school.manage nebo roles.manage.",
)
def policies(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session)
    permission = next(
        (
            code
            for code in ("audit.read", "school.manage", "roles.manage")
            if code in actor.permissions
        ),
        "audit.read",
    )
    return current.transaction(
        actor,
        permission,
        lambda _fresh: [
            policy_view(
                dataset,
                next(iter(current.repo.rows("data_policies", dataset=dataset)), None),
            )
            for dataset in sorted(DATASETS)
        ],
    )


@router.put("/{dataset}", response_model=PolicyRead)
def configure(
    dataset: str, payload: PolicyWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)
    permission = (
        "school.manage" if "school.manage" in actor.permissions else "roles.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(dataset in DATASETS, "Neznámá datová oblast.")
            old_rows = current.repo.rows("data_policies", dataset=dataset)
            before = old_rows[0] if old_rows else {"dataset": dataset}
            check_revision(payload, before)
            entity = (
                current.repo.entity(DataPolicy, {"dataset": dataset})
                if old_rows
                else DataPolicy(
                    dataset=dataset,
                    purpose="",
                    lawful_basis="",
                    source="",
                    recipients=[],
                    retention_rule="",
                    reviewed_by=fresh.user.id,
                )
            )
            for k, v in payload.model_dump(
                exclude={"command_id", "expected_revision"}
            ).items():
                setattr(entity, k, v)
            entity.reviewed_by = fresh.user.id
            entity.reviewed_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "privacy.policy_configured",
                "data_policies",
                dataset,
                before=audit_snapshot(entity, before),
                after=audit_snapshot(entity, entity.model_dump(mode="json")),
            )
            return PolicyRead.model_validate(
                policy_view(dataset, entity.model_dump())
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "privacy.policy", dataset, apply)

    return current.transaction(actor, permission, action)
