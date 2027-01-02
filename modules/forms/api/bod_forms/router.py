from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize
from bod_core.operations.schemas import RevisionCommand
from fastapi import Query, Response

from . import drafts as drafts_service
from . import enrollment_impact as enrollment_impact_service
from . import overview as overview_service
from . import responses as responses_service
from . import versions as versions_service
from .fields import FIELD_RULES, FormFieldRules
from .response_export import export_responses
from .schemas import (
    ChangeResponse,
    CreateForm,
    EnrollmentFormImpactRead,
    EnrollmentFormImpactRequest,
    FormProgress,
    FormVersionRead,
    ManageVersion,
    Respond,
    ResponseDraftRead,
    ResponseRead,
    ResponseRevisionRead,
    SaveResponseDraft,
    UpdateDraft,
)

router = domain_router("/forms", "forms")


@router.get("/field-rules", response_model=FormFieldRules)
def field_rules(actor: CurrentContextDep) -> FormFieldRules:
    authorize(
        bool(
            {"forms.read", "forms.respond", "forms.write", "forms.manage"}
            & actor.permissions
        ),
        "K formulářům nemáš přístup.",
    )
    return FIELD_RULES


@router.post("/enrollment-impact", response_model=EnrollmentFormImpactRead)
def enrollment_form_impact(
    payload: EnrollmentFormImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return enrollment_impact_service.enrollment_form_impact(
        payload=payload, actor=actor, session=session, offset=offset, limit=limit
    )


@router.post("", response_model=FormVersionRead, status_code=201)
def create(
    payload: CreateForm, actor: CurrentContextDep, session: SessionDep
) -> object:
    return versions_service.create(payload=payload, actor=actor, session=session)


@router.post("/{form_id}/versions", response_model=FormVersionRead, status_code=201)
def new_version(
    form_id: UUID, payload: CreateForm, actor: CurrentContextDep, session: SessionDep
) -> object:
    return versions_service.new_version(
        form_id=form_id, payload=payload, actor=actor, session=session
    )


@router.post("/versions/{version_id}/publish", response_model=FormVersionRead)
def publish(
    version_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return versions_service.publish(
        version_id=version_id, payload=payload, actor=actor, session=session
    )


@router.post("/versions/{version_id}/lifecycle", response_model=FormVersionRead)
def manage_version(
    version_id: UUID,
    payload: ManageVersion,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return versions_service.manage_version(
        version_id=version_id, payload=payload, actor=actor, session=session
    )


@router.patch("/versions/{version_id}", response_model=FormVersionRead)
def update_draft(
    version_id: UUID,
    payload: UpdateDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return versions_service.update_draft(
        version_id=version_id, payload=payload, actor=actor, session=session
    )


@router.get("", response_model=list[FormVersionRead])
def forms(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return overview_service.forms(
        actor=actor, session=session, offset=offset, limit=limit
    )


@router.get("/versions/{version_id}", response_model=FormVersionRead)
def version_detail(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return versions_service.version_detail(
        version_id=version_id, actor=actor, session=session
    )


@router.get(
    "/versions/{version_id}/response-draft", response_model=ResponseDraftRead | None
)
def get_response_draft(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return drafts_service.get_response_draft(
        version_id=version_id, actor=actor, session=session
    )


@router.put("/versions/{version_id}/response-draft", response_model=ResponseDraftRead)
def save_response_draft(
    version_id: UUID,
    payload: SaveResponseDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return drafts_service.save_response_draft(
        version_id=version_id, payload=payload, actor=actor, session=session
    )


@router.get("/versions/{version_id}/progress", response_model=FormProgress)
def progress(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    return overview_service.progress(
        version_id=version_id,
        actor=actor,
        session=session,
        q=q,
        offset=offset,
        limit=limit,
    )


@router.post(
    "/versions/{version_id}/responses", response_model=ResponseRead, status_code=201
)
def respond(
    version_id: UUID, payload: Respond, actor: CurrentContextDep, session: SessionDep
) -> object:
    return responses_service.respond(
        version_id=version_id, payload=payload, actor=actor, session=session
    )


@router.get(
    "/versions/{version_id}/responses/{response_id}/history",
    response_model=list[ResponseRevisionRead],
)
def response_history(
    version_id: UUID,
    response_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return responses_service.response_history(
        version_id=version_id,
        response_id=response_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
    )


@router.post(
    "/versions/{version_id}/responses/{response_id}/change", response_model=ResponseRead
)
def change_response(
    version_id: UUID,
    response_id: UUID,
    payload: ChangeResponse,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return responses_service.change_response(
        version_id=version_id,
        response_id=response_id,
        payload=payload,
        actor=actor,
        session=session,
    )


@router.get("/versions/{version_id}/responses", response_model=list[ResponseRead])
def responses(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    status: Literal["submitted", "withdrawn"] | None = None,
    responded_by: UUID | None = None,
) -> object:
    return responses_service.responses(
        version_id=version_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
        status=status,
        responded_by=responded_by,
    )


@router.get(
    "/versions/{version_id}/export",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
def export(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int | None = Query(None, ge=1, le=100),
    status: Literal["submitted", "withdrawn"] | None = None,
    responded_by: UUID | None = None,
) -> Response:
    content = export_responses(
        version_id=version_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
        status=status,
        responded_by=responded_by,
    )
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": "attachment; filename=responses.csv",
            "Cache-Control": "no-store",
        },
    )
