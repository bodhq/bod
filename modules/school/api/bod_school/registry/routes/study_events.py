from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import execute, reject
from fastapi import Depends, Query, Request
from sqlalchemy import select

from ..models import RegistryStudyEvent
from ..study_codes import check_codes
from ..study_events import (
    StudyEventCreate,
    StudyEventRead,
    checked_source,
    timeline_conflict,
    view,
)
from ..study_import import (
    ConfirmImport,
    ConfirmTransfer,
    ImportPlan,
    StudyImport,
    StudyTransfer,
    apply_import,
    prepare,
)

router = domain_router("/registry/study-events", "registry study events")


@router.post("", response_model=StudyEventRead, status_code=201)
def create_event(
    payload: StudyEventCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_students", id=payload.student_id)
            current.repo.one("registry_institutions", id=payload.institution_id)
            correcting = payload.corrects_event_id is not None
            require(
                correcting == (payload.expected_corrected_revision is not None)
                and correcting == (payload.correction_reason is not None),
                "Oprava vyžaduje původní událost, její revizi a důvod.",
                reason="registry_study_correction_invalid",
            )
            if payload.corrects_event_id:
                previous = current.repo.one(
                    "registry_study_events", id=payload.corrects_event_id
                )
                require(
                    previous["student_id"] == payload.student_id
                    and previous["institution_id"] == payload.institution_id,
                    "Oprava musí patřit stejné osobě a zařízení.",
                    reason="registry_study_correction_scope_invalid",
                )
                if record_revision(previous) != payload.expected_corrected_revision:
                    reject("stale_revision", "Podklad opravy se změnil.")
                if current.repo.rows(
                    "registry_study_events", corrects_event_id=payload.corrects_event_id
                ):
                    reject(
                        "stale_revision",
                        "Událost již byla opravena. Načtěte poslední verzi.",
                    )
            # The school write lock serializes this check with batch imports.
            history = current.repo.rows(
                "registry_study_events",
                student_id=payload.student_id,
                institution_id=payload.institution_id,
            )
            source = checked_source(payload, history)
            codes = check_codes(payload, importing=False)
            require(
                all(status == "valid" for status in codes.values()),
                "Chybějící nebo neznámý kód studijní události.",
                reason="registry_study_code_invalid",
                context={"codes": codes},
            )
            conflict = timeline_conflict(
                history,
                [(payload.event_type, payload.effective_on)],
                payload.corrects_event_id,
            )
            if conflict:
                reject(
                    "registry_study_timeline_conflict",
                    "Události na sebe v historii studia nenavazují.",
                    events=[
                        {"event_type": kind, "effective_on": day.isoformat()}
                        for kind, day in sorted(conflict)
                    ],
                )
            entity = RegistryStudyEvent(
                source_reference=source,
                **payload.model_dump(
                    exclude={
                        "command_id",
                        "expected_corrected_revision",
                        "source_reference",
                    }
                ),
                recorded_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.study_event_recorded", entity)
            return StudyEventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.study_event_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[StudyEventRead])
def list_events(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    institution_id: UUID | None = None,
    include_superseded: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )

    def read(_fresh: AccessContext) -> list[StudyEventRead]:
        table = current.repo.table("registry_study_events")
        corrected = table.alias("corrected")
        is_superseded = (
            select(corrected.c.id)
            .where(corrected.c.corrects_event_id == table.c.id)
            .exists()
        )
        query = select(table, is_superseded.label("superseded")).where(
            table.c.student_id == student_id
        )
        if institution_id is not None:
            query = query.where(table.c.institution_id == institution_id)
        if not include_superseded:
            query = query.where(~is_superseded)
        rows = current.repo.db.execute(
            query.order_by(table.c.effective_on, table.c.recorded_at, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [StudyEventRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


async def import_size(request: Request) -> None:
    require(
        len(await request.body()) <= 1_000_000,
        "Import je příliš velký.",
        reason="registry_study_import_size",
    )


@router.post(
    "/import-preview", response_model=ImportPlan, dependencies=[Depends(import_size)]
)
def preview_import(
    payload: StudyImport | StudyTransfer, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )
    return current.transaction(
        actor, "registry.manage", lambda _: prepare(current, payload)
    )


@router.post("/import", response_model=ImportPlan, dependencies=[Depends(import_size)])
def confirm_import(
    payload: ConfirmImport | ConfirmTransfer,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        return execute(
            current.repo,
            fresh,
            payload,
            "registry.study_import",
            payload.student_id,
            lambda: apply_import(current, fresh, payload),
        )

    return current.transaction(actor, "registry.manage", action)
