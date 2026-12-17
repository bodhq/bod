from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.operations.schemas import RevisionCommand
from fastapi import Query

from . import conversation_management as conversation_management_service
from . import message_actions as message_actions_service
from . import message_delivery as message_delivery_service
from . import message_search as message_search_service
from .attachments import (
    AttachmentPreview,
    AttachmentRequest,
)
from .schemas import (
    ChangeMember,
    ConversationView,
    EditMessage,
    GroupMention,
    HideMessage,
    MemberRead,
    MessageContextRead,
    MessageHistoryRead,
    MessageMutationRead,
    MessageSearchResult,
    MessageView,
    NewConversation,
    ReadMessages,
    SavedMessageRead,
    SendMessage,
    SetMarker,
    SetReaction,
)
from .service import change_marker, mutate_message

router = domain_router("/communication", "communication")


@router.get("/search/messages", response_model=list[MessageSearchResult])
def search_messages(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=200),
    author_id: UUID | None = None,
    conversation_id: UUID | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    has_attachments: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return message_search_service.search_messages(
        actor=actor,
        session=session,
        q=q,
        author_id=author_id,
        conversation_id=conversation_id,
        date_from=date_from,
        date_to=date_to,
        has_attachments=has_attachments,
        offset=offset,
        limit=limit,
    )


@router.post("/conversations", response_model=ConversationView, status_code=201)
def create(
    payload: NewConversation, actor: CurrentContextDep, session: SessionDep
) -> object:
    return conversation_management_service.create(
        payload=payload, actor=actor, session=session
    )


@router.get("/conversations", response_model=list[ConversationView])
def conversations(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=200),
    scope: Literal["all", "chats", "channels"] = "all",
    unread_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return conversation_management_service.conversations(
        actor=actor,
        session=session,
        q=q,
        scope=scope,
        unread_only=unread_only,
        offset=offset,
        limit=limit,
    )


@router.post(
    "/conversations/{conversation_id}/mentions/preview",
    response_model=dict[str, int | str],
)
def preview_group_mentions(
    conversation_id: UUID,
    payload: list[GroupMention],
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return message_delivery_service.preview_group_mentions(
        conversation_id=conversation_id, payload=payload, actor=actor, session=session
    )


@router.post(
    "/conversations/{conversation_id}/messages/preview",
    response_model=AttachmentPreview,
)
def preview_attachments(
    conversation_id: UUID,
    payload: AttachmentRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return message_delivery_service.preview_attachments(
        conversation_id=conversation_id, payload=payload, actor=actor, session=session
    )


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageView,
    status_code=201,
)
def send(
    conversation_id: UUID,
    payload: SendMessage,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return message_delivery_service.send(
        conversation_id=conversation_id, payload=payload, actor=actor, session=session
    )


@router.get(
    "/conversations/{conversation_id}/messages", response_model=list[MessageView]
)
def messages(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    before_sequence: int | None = Query(None, ge=1),
    after_sequence: int | None = Query(None, ge=1),
    thread_message_id: UUID | None = None,
    roots_only: bool = False,
    pinned_only: bool = False,
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return message_search_service.messages(
        conversation_id=conversation_id,
        actor=actor,
        session=session,
        before_sequence=before_sequence,
        after_sequence=after_sequence,
        thread_message_id=thread_message_id,
        roots_only=roots_only,
        pinned_only=pinned_only,
        limit=limit,
    )


@router.get("/messages/{message_id}", response_model=MessageView)
def message_detail(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return message_search_service.message_detail(
        message_id=message_id, actor=actor, session=session
    )


@router.get("/messages/{message_id}/context", response_model=MessageContextRead)
def message_context(
    message_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    before: int = Query(20, ge=0, le=50),
    after: int = Query(20, ge=0, le=50),
) -> object:
    return message_search_service.message_context(
        message_id=message_id, actor=actor, session=session, before=before, after=after
    )


@router.post("/messages/{message_id}/pin", response_model=dict[str, bool])
def pin_message(
    message_id: UUID, payload: SetMarker, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_marker(message_id, payload, actor, session, pin=True)


@router.post("/messages/{message_id}/save", response_model=dict[str, bool])
def save_message(
    message_id: UUID, payload: SetMarker, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_marker(message_id, payload, actor, session, pin=False)


@router.get("/saved-messages", response_model=list[SavedMessageRead])
def saved_messages(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return message_actions_service.saved_messages(
        actor=actor, session=session, offset=offset, limit=limit
    )


@router.post("/messages/{message_id}/hide", response_model=MessageMutationRead)
def hide_message(
    message_id: UUID,
    payload: HideMessage,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return mutate_message(message_id, payload, actor, session, body=None)


@router.post("/messages/{message_id}/edit", response_model=MessageMutationRead)
def edit_message(
    message_id: UUID,
    payload: EditMessage,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return mutate_message(message_id, payload, actor, session, body=payload.body)


@router.post("/messages/{message_id}/remove", response_model=MessageMutationRead)
def remove_message(
    message_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return mutate_message(message_id, payload, actor, session, body=None)


@router.get("/messages/{message_id}/history", response_model=list[MessageHistoryRead])
def message_history(
    message_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return message_actions_service.message_history(
        message_id=message_id, actor=actor, session=session, offset=offset, limit=limit
    )


@router.post("/messages/{message_id}/reaction", response_model=dict[str, bool])
def set_reaction(
    message_id: UUID,
    payload: SetReaction,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return message_actions_service.set_reaction(
        message_id=message_id, payload=payload, actor=actor, session=session
    )


@router.post("/conversations/{conversation_id}/read", response_model=dict[str, int])
def mark_read(
    conversation_id: UUID,
    payload: ReadMessages,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return conversation_management_service.mark_read(
        conversation_id=conversation_id, payload=payload, actor=actor, session=session
    )


@router.post("/conversations/{conversation_id}/members", response_model=dict[str, bool])
def change_member(
    conversation_id: UUID,
    payload: ChangeMember,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return conversation_management_service.change_member(
        conversation_id=conversation_id, payload=payload, actor=actor, session=session
    )


@router.get("/conversations/{conversation_id}/members", response_model=list[MemberRead])
def members(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return conversation_management_service.members(
        conversation_id=conversation_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
    )
