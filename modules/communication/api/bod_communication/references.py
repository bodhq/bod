from datetime import timedelta
from typing import Annotated, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.auth.models import AuthSession
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import DomainService, authorize, require
from bod_core.domain.workflows import service
from bod_core.media.router import permitted
from bod_core.modules import definitions, table_available
from bod_core.operations.service import IdempotentCommand, execute
from bod_core.users.models import User, utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import CommunicationReference, Conversation, Message
from .router import member, require_writable_conversation

router = APIRouter(
    prefix="/communication/references",
    tags=["communication references"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


ReferenceType = Literal[
    "student_grades",
    "school_assignments",
    "school_forms",
    "form_versions",
    "activity_versions",
    "classbook_entries",
    "absence_excuse_requests",
    "lesson_occurrences",
    "lesson_changes",
]

SOURCE_MODULES = {
    "student_grades": "grading",
    "school_assignments": "assignments",
    "school_forms": "forms",
    "form_versions": "forms",
    "activity_versions": "assignments",
    "classbook_entries": "classbook",
    "absence_excuse_requests": "classbook",
    "lesson_occurrences": "timetable",
    "lesson_changes": "timetable",
}


class ReferencePreviewInput(DomainInput):
    conversation_id: UUID
    source_type: ReferenceType
    source_id: UUID


class ReferencePreviewRead(DomainRead):
    conversation_id: UUID
    source_type: ReferenceType
    source_id: UUID
    source_accessible: bool
    audience_checked: bool = True
    sharing_available: bool = False


class ReferenceCreate(IdempotentCommand):
    conversation_id: UUID
    source_type: ReferenceType
    source_id: UUID


class ReferenceReceipt(DomainRead):
    message_id: UUID
    conversation_id: UUID


class ReferenceCard(DomainRead):
    message_id: UUID
    available: bool
    source_type: ReferenceType | None = None
    source_id: UUID | None = None
    reason: Literal["unavailable"] | None = None
    status: str | None = None
    title: str | None = None
    allowed_actions: list[Literal["open"]] = Field(default_factory=list)


class ReferenceSource(DomainRead):
    source_type: ReferenceType
    source_id: UUID
    status: str | None = None


class ReferenceSourcePage(DomainRead):
    sources: list[ReferenceSource]
    has_more: bool
    offset: int
    limit: int


class ReferenceDestination(DomainRead):
    conversation_id: UUID
    kind: str
    title: str | None


class ReferenceDestinationPage(DomainRead):
    conversations: list[ReferenceDestination]
    has_more: bool
    offset: int
    limit: int


def audience_allowed(
    current: DomainService,
    actor: AccessContext,
    conversation_id: UUID,
    source_type: str,
    source_id: UUID,
) -> bool:
    if not permitted(current, actor, source_type, source_id, False):
        return False
    members = [
        row
        for row in current.repo.rows(
            "conversation_members", conversation_id=conversation_id
        )
        if row["removed_at"] is None
    ]
    for row in members:
        if row["user_id"] == actor.user.id:
            continue
        user = current.repo.db.get(User, row["user_id"])
        if user is None or not user.is_active:
            return False
        roles = current.access.repo.role_codes(user.id)
        allowed = False
        for role in roles:
            probe = AuthSession(
                user_id=user.id,
                # pouze neulozeny kontext opravneni, nikoli prihlasovaci token
                token_hash="audience-check",  # nosec B106
                active_role_code=role,
                expires_at=utcnow() + timedelta(minutes=1),
            )
            context = current.access.context(user, probe)
            if permitted(current, context, source_type, source_id, False):
                allowed = True
                break
        if not allowed:
            return False
    return True


def can_share(
    current: DomainService,
    actor: AccessContext,
    conversation_id: UUID,
    source_type: str,
    source_id: UUID,
) -> bool:
    try:
        require_writable_conversation(current.repo, actor, conversation_id)
    except AccessError:
        return False
    return audience_allowed(current, actor, conversation_id, source_type, source_id)


@router.post("/preview", response_model=ReferencePreviewRead)
def reference_preview(
    payload: ReferencePreviewInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> ReferencePreviewRead:
        member(current.repo, fresh, payload.conversation_id)
        accessible = permitted(
            current, fresh, payload.source_type, payload.source_id, False
        )
        return ReferencePreviewRead(
            conversation_id=payload.conversation_id,
            source_type=payload.source_type,
            source_id=payload.source_id,
            source_accessible=accessible,
            audience_checked=accessible,
            sharing_available=accessible
            and can_share(
                current,
                fresh,
                payload.conversation_id,
                payload.source_type,
                payload.source_id,
            ),
        )

    return current.transaction(actor, "communication.use", read)


@router.get("/sources", response_model=ReferenceSourcePage)
def reference_sources(
    source_type: ReferenceType,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> ReferenceSourcePage:
        if SOURCE_MODULES[source_type] not in definitions or not table_available(
            source_type
        ):
            return ReferenceSourcePage(
                sources=[], has_more=False, offset=offset, limit=limit
            )
        table = current.repo.table(source_type)
        selected: list[ReferenceSource] = []
        seen = 0
        for row in current.repo.db.execute(
            select(table).order_by(table.c.id)
        ).mappings():
            if not permitted(current, fresh, source_type, row["id"], False):
                continue
            if seen >= offset:
                selected.append(
                    ReferenceSource(
                        source_type=source_type,
                        source_id=row["id"],
                        status=row.get("status") or row.get("change_type"),
                    )
                )
                if len(selected) > limit:
                    break
            seen += 1
        return ReferenceSourcePage(
            sources=selected[:limit],
            has_more=len(selected) > limit,
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "communication.use", read)


@router.get("/destinations", response_model=ReferenceDestinationPage)
def reference_destinations(
    source_type: ReferenceType,
    source_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> ReferenceDestinationPage:
        authorize(
            permitted(current, fresh, source_type, source_id, False),
            "Záznam není dostupný.",
        )
        table = current.repo.table("conversations")
        members = current.repo.table("conversation_members")
        query = (
            select(table)
            .join(members, members.c.conversation_id == table.c.id)
            .where(members.c.user_id == fresh.user.id, members.c.removed_at.is_(None))
            .order_by(table.c.created_at, table.c.id)
        )
        found: list[ReferenceDestination] = []
        seen = 0
        for row in current.repo.db.execute(query).mappings():
            if not can_share(current, fresh, row["id"], source_type, source_id):
                continue
            if seen >= offset:
                found.append(
                    ReferenceDestination(
                        conversation_id=row["id"], kind=row["kind"], title=row["title"]
                    )
                )
                if len(found) > limit:
                    break
            seen += 1
        return ReferenceDestinationPage(
            conversations=found[:limit],
            has_more=len(found) > limit,
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "communication.use", read)


@router.post("", response_model=ReferenceReceipt, status_code=201)
def create_reference(
    payload: ReferenceCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, object]:
        member(current.repo, fresh, payload.conversation_id)
        require_writable_conversation(current.repo, fresh, payload.conversation_id)
        authorize(
            permitted(current, fresh, payload.source_type, payload.source_id, False),
            "Záznam není dostupný.",
        )

        def apply() -> dict[str, object]:
            require(
                audience_allowed(
                    current,
                    fresh,
                    payload.conversation_id,
                    payload.source_type,
                    payload.source_id,
                ),
                "Záznam není dostupný všem členům konverzace.",
                reason="reference_audience_mismatch",
            )
            entity = Message(
                conversation_id=payload.conversation_id,
                sent_by=fresh.user.id,
                body="Sdílený školní záznam.",
            )
            current.repo.add(entity)
            current.repo.flush()
            current.repo.add(
                CommunicationReference(
                    message_id=entity.id,
                    source_type=payload.source_type,
                    source_id=payload.source_id,
                )
            )
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "communication.message_sent",
                "messages",
                str(entity.id),
                after={
                    "conversation_id": str(payload.conversation_id),
                    "reference": True,
                },
                operation="created",
            )
            return ReferenceReceipt(
                message_id=entity.id, conversation_id=payload.conversation_id
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.reference_create",
            payload.conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/cards", response_model=list[ReferenceCard])
def reference_cards(
    actor: CurrentContextDep,
    session: SessionDep,
    message_ids: Annotated[list[UUID], Query(min_length=1, max_length=100)],
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[ReferenceCard]:
        cards = []
        for identity in message_ids:
            messages = current.repo.rows("messages", id=identity)
            references = current.repo.rows(
                "communication_references", message_id=identity
            )
            accessible = bool(
                messages
                and references
                and messages[0]["deleted_at"] is None
                and any(
                    row["removed_at"] is None
                    for row in current.repo.rows(
                        "conversation_members",
                        conversation_id=messages[0]["conversation_id"],
                        user_id=fresh.user.id,
                    )
                )
                and permitted(
                    current,
                    fresh,
                    references[0]["source_type"],
                    references[0]["source_id"],
                    False,
                )
            )
            if accessible:
                reference = references[0]
                source = current.repo.rows(
                    reference["source_type"], id=reference["source_id"]
                )
                if source:
                    title = source[0].get("title")
                    if reference["source_type"] == "form_versions":
                        forms = current.repo.rows(
                            "school_forms", id=source[0]["form_id"]
                        )
                        title = forms[0]["title"] if forms else None
                    status = source[0].get("status") or source[0].get("change_type")
                    if reference["source_type"] == "lesson_occurrences":
                        changes = current.repo.rows(
                            "lesson_changes",
                            lesson_occurrence_id=reference["source_id"],
                        )
                        status = changes[0]["change_type"] if changes else "scheduled"
                    cards.append(
                        ReferenceCard(
                            message_id=identity,
                            available=True,
                            source_type=reference["source_type"],
                            source_id=reference["source_id"],
                            status=status,
                            title=title,
                            allowed_actions=["open"],
                        )
                    )
                    continue
            cards.append(
                ReferenceCard(
                    message_id=identity, available=False, reason="unavailable"
                )
            )
        return cards

    return current.transaction(actor, "communication.use", read)
