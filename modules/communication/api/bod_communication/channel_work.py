from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.modules import definitions
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, reject
from bod_core.users.models import utcnow
from pydantic import Field
from sqlmodel import Session

from .history import readable
from .models import CommunicationSystemPost, Conversation
from .projections import SourceDescription, describe_source
from .service import member
from .system_posts import (
    AssignmentPostPreview,
    post_linked_source,
    post_revision,
    require_publisher,
)


class ChannelWork(SourceDescription):
    source_type: str
    source_id: UUID
    status: str
    live_session_id: UUID | None = None
    action: Literal["open", "continue", "join"] = "open"


class Announcement(DomainInput):
    assignment_id: UUID
    channel_ids: list[UUID] = Field(min_length=1, max_length=50)
    require_acknowledgement: bool = False


class PublishAnnouncement(RevisionCommand):
    selection: Announcement


class AnnouncementPlan(DomainRead):
    preview_revision: str
    title: str
    due_at: datetime
    audiences: dict[str, int]
    message_ids: list[UUID]


def announce(
    payload: Announcement,
    actor: AccessContext,
    session: Session,
    command: PublishAnnouncement | None = None,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        require(
            len(payload.channel_ids) == len(set(payload.channel_ids)),
            "Kanál je uveden vícekrát.",
            reason="channel_duplicate",
        )
        targets = {}
        revisions = []
        for channel_id in payload.channel_ids:
            channel = repo.one("communication_channels", id=channel_id)
            cid = channel["conversation_id"]
            request = AssignmentPostPreview(
                assignment_id=payload.assignment_id, conversation_id=cid
            )
            require_publisher(current, fresh, request)
            revisions.append(post_revision(current, fresh, request))
            targets[channel_id] = (
                cid,
                {
                    str(r["user_id"])
                    for r in repo.rows("conversation_members", conversation_id=cid)
                    if r["removed_at"] is None and r["user_id"] != fresh.user.id
                },
            )
        assignment = repo.one("school_assignments", id=payload.assignment_id)
        revision = digest([fresh.user.id, payload.model_dump(), revisions])

        def apply() -> dict[str, Any]:
            ids = []
            if command:
                if command.expected_revision != revision:
                    reject("stale_revision", "Obnovte náhled oznámení.")
                for channel_id, (cid, users) in targets.items():
                    post_linked_source(
                        repo,
                        fresh,
                        channel_id,
                        "school_assignments",
                        payload.assignment_id,
                        "assignment_published",
                    )
                    post = repo.one(
                        "communication_system_posts",
                        conversation_id=cid,
                        source_type="school_assignments",
                        source_id=payload.assignment_id,
                        event_type="assignment_published",
                    )
                    message = readable(repo, fresh.user.id, post["message_id"])
                    authorize(
                        post["created_by"] == fresh.user.id
                        and message["deleted_at"] is None,
                        "Oznámení není dostupné.",
                    )
                    if payload.require_acknowledgement:
                        entity = repo.entity(
                            CommunicationSystemPost, {"id": post["id"]}
                        )
                        visible = {
                            str(r["user_id"])
                            for r in repo.rows(
                                "conversation_members", conversation_id=cid
                            )
                            if r["removed_at"] is None
                            and r["hidden_through"] < message["sequence"]
                        }
                        entity.acknowledgement = {
                            uid: entity.acknowledgement.get(uid)
                            for uid in users & visible
                        }
                        repo.add(entity)
                        repo.flush()
                    ids.append(post["message_id"])
            return AnnouncementPlan(
                preview_revision=revision,
                title=assignment["title"],
                due_at=assignment["due_at"],
                audiences={str(cid): len(users) for cid, (_, users) in targets.items()},
                message_ids=ids,
            ).model_dump(mode="json")

        if command:
            return execute(
                repo,
                fresh,
                command,
                "communication.announce",
                payload.assignment_id,
                apply,
            )
        return apply()

    return current.transaction(actor, "communication.use", action)


class RecipientRead(DomainRead):
    user_id: UUID
    display_label: str
    status: Literal["pending", "confirmed"]
    confirmed_at: datetime | None


class RecipientPage(DomainRead):
    total: int
    confirmed: int
    pending: int
    items: list[RecipientRead]


def receipts(
    message_id: UUID,
    actor: AccessContext,
    session: Session,
    confirm: bool,
    page: tuple[int, int] | None = None,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        message = readable(repo, fresh.user.id, message_id)
        post = repo.one("communication_system_posts", message_id=message_id)
        authorize(
            message["deleted_at"] is None
            and post["source_type"] == "school_assignments"
            and bool(
                describe_source(current, fresh, post["source_type"], post["source_id"])
            ),
            "Oznámení není dostupné.",
        )
        uid = str(fresh.user.id)
        if confirm:
            authorize(uid in post["acknowledgement"], "Potvrzení není požadováno.")
            entity = repo.entity(CommunicationSystemPost, {"id": post["id"]})
            entity.acknowledgement = entity.acknowledgement | {
                uid: entity.acknowledgement[uid] or utcnow().isoformat()
            }
            repo.add(entity)
            repo.flush()
            return {uid: entity.acknowledgement[uid]}
        authorize(post["created_by"] == fresh.user.id, "Přehled patří autorovi.")
        require_publisher(
            current,
            fresh,
            AssignmentPostPreview(
                assignment_id=post["source_id"],
                conversation_id=message["conversation_id"],
            ),
        )
        active = {
            str(r["user_id"])
            for r in repo.rows(
                "conversation_members", conversation_id=message["conversation_id"]
            )
            if r["removed_at"] is None and r["hidden_through"] < message["sequence"]
        }
        from bod_core.people.cards import account_card
        from sqlalchemy import select

        users = repo.table("users")
        selected = {
            UUID(k): v for k, v in post["acknowledgement"].items() if k in active
        }
        accounts = (
            repo.db.execute(
                select(users)
                .where(users.c.id.in_(selected), users.c.is_active.is_(True))
                .order_by(users.c.id)
            )
            .mappings()
            .all()
        )
        if page is None:
            return {str(row["id"]): selected[row["id"]] for row in accounts}
        offset, limit = page
        confirmed = sum(selected[row["id"]] is not None for row in accounts)
        return RecipientPage(
            total=len(accounts),
            confirmed=confirmed,
            pending=len(accounts) - confirmed,
            items=[
                RecipientRead(
                    user_id=row["id"],
                    display_label=account_card(row, fresh.user.id, show_avatar=False)[
                        "display_label"
                    ],
                    status="confirmed" if selected[row["id"]] else "pending",
                    confirmed_at=selected[row["id"]],
                )
                for row in accounts[offset : offset + limit]
            ],
        ).model_dump()

    return current.transaction(actor, "communication.use", action)


class PendingAcknowledgement(DomainRead):
    message_id: UUID
    conversation_id: UUID
    channel_id: UUID
    team_id: UUID
    created_at: datetime
    assignment_id: UUID
    title: str
    due_at: datetime


class PendingPage(DomainRead):
    items: list[PendingAcknowledgement]
    next_before_sequence: int | None


class LessonNotice(DomainInput):
    channel_id: UUID
    change_id: UUID


class ConfirmLessonNotice(RevisionCommand):
    selection: LessonNotice


class LessonNoticePlan(DomainRead):
    preview_revision: str
    recipient_count: int
    message_id: UUID | None
    context: SourceDescription


def lesson_notice(
    payload: LessonNotice,
    actor: AccessContext,
    session: Session,
    command: ConfirmLessonNotice | None = None,
) -> object:
    from .references import audience_allowed
    from .service import require_writable_conversation

    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            "timetable" in definitions
            and bool({"timetable.edit", "timetable.substitute"} & fresh.permissions),
            "Změnu oznamuje správce výuky.",
        )
        channel = repo.one("communication_channels", id=payload.channel_id)
        cid = channel["conversation_id"]
        member(repo, fresh, cid)
        require_writable_conversation(repo, fresh, cid)
        source = describe_source(current, fresh, "lesson_changes", payload.change_id)
        authorize(
            bool(source)
            and audience_allowed(
                current, fresh, cid, "lesson_changes", payload.change_id
            ),
            "Změna není dostupná všem členům.",
        )

        def apply() -> dict[str, Any]:
            audience = sorted(
                (
                    r
                    for r in repo.rows("conversation_members", conversation_id=cid)
                    if r["removed_at"] is None
                ),
                key=digest,
            )
            revision = digest(
                [
                    fresh.user.id,
                    channel,
                    repo.one("lesson_changes", id=payload.change_id),
                    source,
                    audience,
                ]
            )
            if command:
                if command.expected_revision != revision:
                    reject("stale_revision", "Obnovte náhled změny.")
                post_linked_source(
                    repo,
                    fresh,
                    payload.channel_id,
                    "lesson_changes",
                    payload.change_id,
                    "lesson_changed",
                )
            posts = repo.rows(
                "communication_system_posts",
                conversation_id=cid,
                source_type="lesson_changes",
                source_id=payload.change_id,
            )
            message_id = posts[0]["message_id"] if posts else None
            if message_id:
                previous = readable(repo, fresh.user.id, message_id)
                require(
                    not previous["deleted_at"],
                    "Oznámení bylo odstraněno.",
                    reason="message_deleted",
                )
                audience = [
                    m for m in audience if m["hidden_through"] < previous["sequence"]
                ]
            return LessonNoticePlan(
                preview_revision=revision,
                recipient_count=sum(r["user_id"] != fresh.user.id for r in audience),
                message_id=message_id,
                context=SourceDescription.model_validate(source),
            ).model_dump(mode="json")

        if command:
            return execute(
                repo,
                fresh,
                command,
                "communication.lesson_notice",
                payload.change_id,
                apply,
            )
        return apply()

    return current.transaction(actor, "communication.use", action)
