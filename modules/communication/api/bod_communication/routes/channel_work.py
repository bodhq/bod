from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import instant
from bod_core.domain.workflows import service
from bod_core.modules import definitions
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import func, select

from ..channel_work import (
    Announcement,
    AnnouncementPlan,
    ChannelWork,
    ConfirmLessonNotice,
    LessonNotice,
    LessonNoticePlan,
    PendingAcknowledgement,
    PendingPage,
    PublishAnnouncement,
    RecipientPage,
    announce,
    lesson_notice,
    receipts,
)
from ..history import visible_messages
from ..message_origins import message_origins
from ..models import Conversation
from ..projections import describe_source
from ..service import member

router = domain_router("/communication", "channel work")


@router.get("/channels/{channel_id}/work", response_model=list[ChannelWork])
def channel_work(
    channel_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def read(fresh: AccessContext) -> list[ChannelWork]:
        channel = repo.one("communication_channels", id=channel_id)
        cid = channel["conversation_id"]
        member(repo, fresh, cid)
        sources: set[tuple[str, UUID]] = set()
        live: dict[UUID, dict[str, Any]] = {}
        for module, links, field, kind in (
            (
                "assignments",
                "assignment_channel_links",
                "assignment_id",
                "school_assignments",
            ),
            (
                "assignments",
                "activity_context_links",
                "version_id",
                "activity_versions",
            ),
            ("forms", "form_context_links", "version_id", "form_versions"),
        ):
            if module in definitions:
                sources.update(
                    (kind, r[field]) for r in repo.rows(links, channel_id=channel_id)
                )
        if "assignments" in definitions:
            for row in repo.rows("activity_live_sessions", channel_id=channel_id):
                if row["status"] != "completed":
                    live[row["version_id"]] = row
                    sources.add(("activity_versions", row["version_id"]))
        messages = visible_messages(repo, fresh.user.id)
        posts = repo.table("communication_system_posts")
        for post in repo.db.execute(
            select(posts)
            .join(messages, messages.c.id == posts.c.message_id)
            .where(messages.c.conversation_id == cid, messages.c.deleted_at.is_(None))
        ).mappings():
            if post["source_type"] in {
                "school_assignments",
                "activity_versions",
                "form_versions",
            }:
                sources.add((post["source_type"], post["source_id"]))
        result = []
        for kind, identity in sorted(sources):
            if (
                "forms" if kind == "form_versions" else "assignments"
            ) not in definitions:
                continue
            card = describe_source(current, fresh, kind, identity)
            if not card:
                continue
            source = repo.one(kind, id=identity)
            if source["status"] != "published" or source.get("archived_at"):
                continue
            status = "open"
            action = "open"
            recipient = str(fresh.person_id) in source["recipient_ids"]
            expired = instant(source["due_at"]) < utcnow()
            session_id = None
            if kind == "school_assignments":
                attempts = repo.rows(
                    "assignment_submissions",
                    assignment_id=identity,
                    student_id=fresh.person_id,
                )
                if attempts:
                    status = attempts[0]["workflow_status"]
                if (
                    recipient
                    and "assignments.submit" in fresh.permissions
                    and (not expired or source["allow_late"])
                    and (not attempts or source["allow_resubmission"])
                    and repo.rows(
                        "assignment_drafts",
                        assignment_id=identity,
                        student_id=fresh.person_id,
                    )
                ):
                    status, action = "draft", "continue"
            elif kind == "form_versions":
                responses = repo.rows(
                    "form_responses", version_id=identity, responded_by=fresh.user.id
                )
                if responses:
                    status = responses[0]["status"]
                if (
                    recipient
                    and not expired
                    and "forms.respond" in fresh.permissions
                    and (not responses or source["allow_response_edit"])
                    and repo.rows(
                        "form_response_drafts",
                        version_id=identity,
                        responded_by=fresh.user.id,
                    )
                ):
                    status, action = "draft", "continue"
            elif source["delivery_mode"] == "live":
                if identity not in live:
                    continue
                session_id = live[identity]["id"]
                status = live[identity]["status"]
                if recipient and "activities.respond" in fresh.permissions:
                    action = (
                        "continue"
                        if repo.rows(
                            "activity_live_participants",
                            session_id=session_id,
                            student_id=fresh.person_id,
                        )
                        else "join"
                    )
            else:
                tries = repo.rows(
                    "activity_attempts", version_id=identity, student_id=fresh.person_id
                )
                if tries:
                    status = max(tries, key=lambda item: item["number"])["status"]
                    if (
                        recipient
                        and status == "in_progress"
                        and not expired
                        and "activities.respond" in fresh.permissions
                    ):
                        action = "continue"
            if expired and status == "open" and session_id is None:
                status = "overdue"
            result.append(
                ChannelWork.model_validate(
                    card
                    | {
                        "source_type": kind,
                        "source_id": identity,
                        "status": status,
                        "live_session_id": session_id,
                        "action": action,
                    }
                )
            )
        return sorted(result, key=lambda item: item.context.due_at or utcnow())

    return current.transaction(actor, "communication.use", read)


@router.post("/announcements/preview", response_model=AnnouncementPlan)
def preview(
    payload: Announcement, actor: CurrentContextDep, session: SessionDep
) -> object:
    return announce(payload, actor, session)


@router.post("/announcements/confirm", response_model=AnnouncementPlan)
def publish(
    payload: PublishAnnouncement, actor: CurrentContextDep, session: SessionDep
) -> object:
    return announce(payload.selection, actor, session, payload)


@router.put(
    "/messages/{message_id}/acknowledgement", response_model=dict[str, datetime]
)
def acknowledge(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return receipts(message_id, actor, session, True)


@router.get(
    "/messages/{message_id}/acknowledgements", response_model=dict[str, datetime | None]
)
def acknowledgements(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return receipts(message_id, actor, session, False)


@router.get("/announcements/pending", response_model=PendingPage)
def pending_announcements(
    actor: CurrentContextDep,
    session: SessionDep,
    before_sequence: int | None = Query(None, gt=0, le=9223372036854775807),
    limit: int = Query(25, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def read(fresh: AccessContext) -> PendingPage:
        messages = visible_messages(repo, fresh.user.id)
        posts = repo.table("communication_system_posts")
        channels = repo.table("communication_channels")
        user_key = str(fresh.user.id)
        # json_type rozlisuje explicitni null od chybejiciho klice
        pending = (
            func.json_type(posts.c.acknowledgement, f'$."{user_key}"') == "null"
            if session.get_bind().dialect.name == "sqlite"
            else posts.c.acknowledgement.contains({user_key: None})
        )
        query = (
            select(
                messages.c.id,
                messages.c.sequence,
                messages.c.conversation_id,
                messages.c.created_at,
                channels.c.id.label("channel_id"),
                channels.c.team_id,
                posts.c.source_id,
            )
            .select_from(
                messages.join(posts, posts.c.message_id == messages.c.id).join(
                    channels, channels.c.conversation_id == messages.c.conversation_id
                )
            )
            .where(
                messages.c.deleted_at.is_(None),
                posts.c.source_type == "school_assignments",
                pending,
            )
            .order_by(messages.c.sequence.desc())
        )
        cursor = before_sequence
        result: list[PendingAcknowledgement] = []
        last = None
        while True:
            page = (
                query.where(messages.c.sequence < cursor)
                if cursor is not None
                else query
            )
            rows = repo.db.execute(page.limit(64)).mappings().all()
            origins = message_origins(repo, fresh, [row["id"] for row in rows])
            for row in rows:
                origin = origins.get(row["id"])
                if (
                    not origin
                    or not origin["acknowledgement_required"]
                    or origin["acknowledged"]
                ):
                    continue
                if len(result) == limit:
                    return PendingPage(items=result, next_before_sequence=last)
                context = origin["event_context"]
                result.append(
                    PendingAcknowledgement(
                        message_id=row["id"],
                        conversation_id=row["conversation_id"],
                        channel_id=row["channel_id"],
                        team_id=row["team_id"],
                        created_at=row["created_at"],
                        assignment_id=row["source_id"],
                        title=context["display_title"],
                        due_at=context["context"]["due_at"],
                    )
                )
                last = row["sequence"]
            if len(rows) < 64:
                return PendingPage(items=result, next_before_sequence=None)
            cursor = rows[-1]["sequence"]

    return current.transaction(actor, "communication.use", read)


@router.post("/lesson-notices/preview", response_model=LessonNoticePlan)
def preview_notice(
    payload: LessonNotice, actor: CurrentContextDep, session: SessionDep
) -> object:
    return lesson_notice(payload, actor, session)


@router.post("/lesson-notices/confirm", response_model=LessonNoticePlan)
def confirm_notice(
    payload: ConfirmLessonNotice, actor: CurrentContextDep, session: SessionDep
) -> object:
    return lesson_notice(payload.selection, actor, session, payload)


@router.get(
    "/messages/{message_id}/acknowledgements/recipients", response_model=RecipientPage
)
def acknowledgement_recipients(
    message_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return receipts(message_id, actor, session, False, (offset, limit))
