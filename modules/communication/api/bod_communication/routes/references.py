from typing import Annotated
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.media.service import permitted
from bod_core.modules import definitions, table_available
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..attachments import ReferenceType
from ..history import visible
from ..models import CommunicationReference, Conversation, Message
from ..projections import describe_source, destination_description
from ..references import (
    SOURCE_MODULES,
    ReferenceCard,
    ReferenceCreate,
    ReferenceDestination,
    ReferenceDestinationPage,
    ReferencePreviewInput,
    ReferencePreviewRead,
    ReferenceReceipt,
    ReferenceSource,
    ReferenceSourcePage,
    audience_allowed,
    can_share,
)
from ..service import member, require_writable_conversation

router = domain_router("/communication/references", "communication references")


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
        description = (
            describe_source(current, fresh, payload.source_type, payload.source_id)
            if accessible
            else None
        )
        sharing = accessible and can_share(
            current,
            fresh,
            payload.conversation_id,
            payload.source_type,
            payload.source_id,
        )
        return ReferencePreviewRead(
            conversation_id=payload.conversation_id,
            source_type=payload.source_type,
            source_id=payload.source_id,
            source_accessible=accessible,
            audience_checked=accessible,
            sharing_available=sharing,
            display_title=description["display_title"] if description else None,
            context=description["context"] if description else None,
            open_target=description["open_target"] if description else None,
            blocked_reason=None
            if sharing
            else "reference_sharing_unavailable"
            if accessible
            else "reference_source_unavailable",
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
            description = describe_source(current, fresh, source_type, row["id"])
            if description is None:
                continue
            if seen >= offset:
                selected.append(ReferenceSource.model_validate(description))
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
                    ReferenceDestination.model_validate(
                        {
                            "conversation_id": row["id"],
                            "kind": row["kind"],
                            "title": row["title"],
                        }
                        | destination_description(current.repo, fresh, dict(row))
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
                and visible(current.repo, fresh.user.id, identity)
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
                    description = describe_source(
                        current, fresh, reference["source_type"], reference["source_id"]
                    )
                    if description is not None:
                        cards.append(
                            ReferenceCard(
                                message_id=identity,
                                available=True,
                                source_type=reference["source_type"],
                                source_id=reference["source_id"],
                                status=description["status"],
                                title=description["display_title"],
                                display_title=description["display_title"],
                                context=description["context"],
                                open_target=description["open_target"],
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


@router.get("/sources/{source_type}/{source_id}", response_model=ReferenceSource)
def reference_source(
    source_type: ReferenceType,
    source_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> dict[str, object]:
        description = describe_source(current, fresh, source_type, source_id)
        if description is None:
            raise AccessError(
                "not_found",
                "Odkazovaný záznam není dostupný.",
                reason="reference_source_unavailable",
            )
        return description

    return current.transaction(actor, "communication.use", read)
