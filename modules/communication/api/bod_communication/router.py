from datetime import datetime
from typing import Any, Literal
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
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import IdempotentCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import and_, case, func, select

from .models import Conversation, ConversationMember, ConversationRead, Message

router = APIRouter(
    prefix="/communication",
    tags=["communication"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class NewConversation(IdempotentCommand):
    kind: Literal["direct", "group"] = "group"
    title: str | None = Field(default=None, max_length=200)
    member_ids: list[UUID] = Field(min_length=1, max_length=100)


class ConversationView(DomainRead):
    id: UUID
    kind: Literal["direct", "group"]
    title: str | None
    created_by: UUID
    created_at: datetime
    unread_count: int = 0
    latest_sequence: int = 0


class MessageView(DomainRead):
    id: UUID
    sequence: int
    conversation_id: UUID
    sent_by: UUID
    body: str
    created_at: datetime


class SendMessage(IdempotentCommand):
    body: str = Field(min_length=1, max_length=20000)


def member(
    repo: DomainRepository, actor: AccessContext, conversation_id: UUID
) -> dict[str, Any]:
    row = repo.one(
        "conversation_members", conversation_id=conversation_id, user_id=actor.user.id
    )
    authorize(row["removed_at"] is None, "Členství v konverzaci bylo odebráno.")
    return row


@router.post("/conversations", response_model=ConversationView, status_code=201)
def create(
    payload: NewConversation, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            users = set(payload.member_ids) | {fresh.user.id}
            require(
                len(payload.member_ids) == len(set(payload.member_ids)),
                "Člen je zadán vícekrát.",
            )
            require(
                payload.kind != "direct" or len(users) == 2,
                "Přímá konverzace má právě dva členy.",
            )
            for identity in users:
                require(
                    current.repo.one("users", id=identity)["is_active"],
                    "Člen musí mít aktivní účet.",
                )
            entity = Conversation(
                kind=payload.kind, title=payload.title, created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            for identity in users:
                current.repo.add(
                    ConversationMember(conversation_id=entity.id, user_id=identity)
                )
            current.repo.flush()
            audit(current, fresh, "communication.conversation_created", entity)
            return ConversationView.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.create", None, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/conversations", response_model=list[ConversationView])
def conversations(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        conversations = current.repo.table("conversations")
        members = current.repo.table("conversation_members")
        messages = current.repo.table("messages")
        reads = current.repo.table("conversation_reads")
        query = (
            select(conversations)
            .join(members, members.c.conversation_id == conversations.c.id)
            .where(members.c.user_id == fresh.user.id, members.c.removed_at.is_(None))
            .order_by(conversations.c.created_at.desc(), conversations.c.id.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = [dict(r) for r in current.repo.db.execute(query).mappings()]
        if not rows:
            return []
        counts = current.repo.db.execute(
            select(
                messages.c.conversation_id,
                func.max(messages.c.sequence).label("latest_sequence"),
                func.sum(
                    case(
                        (
                            and_(
                                messages.c.sent_by != fresh.user.id,
                                messages.c.sequence
                                > func.coalesce(reads.c.through_sequence, 0),
                            ),
                            1,
                        ),
                        else_=0,
                    )
                ).label("unread_count"),
            )
            .outerjoin(
                reads,
                and_(
                    reads.c.conversation_id == messages.c.conversation_id,
                    reads.c.user_id == fresh.user.id,
                ),
            )
            .where(messages.c.conversation_id.in_([r["id"] for r in rows]))
            .group_by(messages.c.conversation_id)
        ).mappings()
        by_id = {r["conversation_id"]: r for r in counts}
        return [
            r
            | {
                "unread_count": by_id[r["id"]]["unread_count"]
                if r["id"] in by_id
                else 0,
                "latest_sequence": by_id[r["id"]]["latest_sequence"]
                if r["id"] in by_id
                else 0,
            }
            for r in rows
        ]

    return current.transaction(actor, "communication.use", read)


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
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            entity = Message(
                conversation_id=conversation_id,
                sent_by=fresh.user.id,
                body=payload.body,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "communication.message_sent", entity)
            return MessageView.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.send", conversation_id, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.get(
    "/conversations/{conversation_id}/messages", response_model=list[MessageView]
)
def messages(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    before_sequence: int | None = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        member(current.repo, fresh, conversation_id)
        table = current.repo.table("messages")
        query = select(table).where(table.c.conversation_id == conversation_id)
        if before_sequence is not None:
            query = query.where(table.c.sequence < before_sequence)
        return [
            dict(row)
            for row in current.repo.db.execute(
                query.order_by(table.c.sequence.desc()).limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, "communication.use", read)


class ReadMessages(IdempotentCommand):
    through_sequence: int = Field(ge=0, strict=True)


@router.post("/conversations/{conversation_id}/read", response_model=dict[str, int])
def mark_read(
    conversation_id: UUID,
    payload: ReadMessages,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            messages = current.repo.table("messages")
            maximum = int(
                current.repo.db.scalar(
                    select(func.coalesce(func.max(messages.c.sequence), 0)).where(
                        messages.c.conversation_id == conversation_id
                    )
                )
                or 0
            )
            require(
                payload.through_sequence <= maximum,
                "Zpráva s tímto pořadím v konverzaci není dostupná.",
            )
            old = current.repo.rows(
                "conversation_reads",
                conversation_id=conversation_id,
                user_id=fresh.user.id,
            )
            entity = (
                current.repo.entity(
                    ConversationRead,
                    {"conversation_id": conversation_id, "user_id": fresh.user.id},
                )
                if old
                else ConversationRead(
                    conversation_id=conversation_id, user_id=fresh.user.id
                )
            )
            entity.through_sequence = max(
                entity.through_sequence, payload.through_sequence
            )
            current.repo.add(entity)
            return {"through_sequence": entity.through_sequence}

        return execute(
            current.repo, fresh, payload, "communication.read", conversation_id, apply
        )

    return current.transaction(actor, "communication.use", action)


class ChangeMember(IdempotentCommand):
    user_id: UUID
    active: bool


@router.post("/conversations/{conversation_id}/members", response_model=dict[str, bool])
def change_member(
    conversation_id: UUID,
    payload: ChangeMember,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        conversation = current.repo.one("conversations", id=conversation_id)
        if "communication.manage" not in fresh.permissions:
            member(current.repo, fresh, conversation_id)
        authorize(
            conversation["created_by"] == fresh.user.id
            or "communication.manage" in fresh.permissions,
            "Členy spravuje zakladatel konverzace.",
        )
        require(conversation["kind"] == "group", "Složení přímé konverzace je neměnné.")

        def apply() -> dict[str, Any]:
            require(
                current.repo.one("users", id=payload.user_id)["is_active"],
                "Účet není aktivní.",
            )
            old = current.repo.rows(
                "conversation_members",
                conversation_id=conversation_id,
                user_id=payload.user_id,
            )
            entity = (
                current.repo.entity(
                    ConversationMember,
                    {"conversation_id": conversation_id, "user_id": payload.user_id},
                )
                if old
                else ConversationMember(
                    conversation_id=conversation_id, user_id=payload.user_id
                )
            )
            before = entity.model_dump(mode="json") if old else None
            entity.removed_at = None if payload.active else utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "communication.membership_changed", entity, before)
            return {"active": payload.active}

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.membership",
            conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "messages":
        return None
    if "communication.use" not in actor.permissions:
        return False
    rows = repo.rows("messages", id=source_id)
    if not rows:
        return False
    message = rows[0]
    members = repo.rows(
        "conversation_members",
        conversation_id=message["conversation_id"],
        user_id=actor.user.id,
    )
    return bool(
        members
        and members[0]["removed_at"] is None
        and (not write or message["sent_by"] == actor.user.id)
    )


class MemberRead(DomainRead):
    user_id: UUID
    name: str
    joined_at: datetime


@router.get("/conversations/{conversation_id}/members", response_model=list[MemberRead])
def members(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import select

    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        member(current.repo, fresh, conversation_id)
        members = current.repo.table("conversation_members")
        users = current.repo.table("users")
        rows = session.execute(
            select(
                members.c.user_id,
                members.c.joined_at,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            )
            .join(users, users.c.id == members.c.user_id)
            .where(
                members.c.conversation_id == conversation_id,
                members.c.removed_at.is_(None),
            )
            .order_by(members.c.joined_at, members.c.user_id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            {
                "user_id": r["user_id"],
                "joined_at": r["joined_at"],
                "name": r["display_name"]
                or " ".join(part for part in (r["first_name"], r["last_name"]) if part)
                or r["username"],
            }
            for r in rows
        ]

    return current.transaction(actor, "communication.use", read)
