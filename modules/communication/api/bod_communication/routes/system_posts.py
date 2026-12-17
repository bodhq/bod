from typing import Any
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.workflows import service
from bod_core.media.service import permitted
from bod_core.operations.service import execute, reject

from ..history import readable
from ..models import (
    CommunicationReference,
    CommunicationSystemPost,
    Conversation,
    Message,
)
from ..projections import describe_source
from ..service import member
from ..system_posts import (
    AssignmentPostPreview,
    AssignmentPostPreviewRead,
    PublishAssignmentPost,
    SystemPostRead,
    SystemReferenceRead,
    post_revision,
    require_publisher,
)

router = domain_router("/communication/system-posts", "communication system posts")


@router.post("/assignment-published/preview", response_model=AssignmentPostPreviewRead)
def preview_assignment_post(
    payload: AssignmentPostPreview,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> AssignmentPostPreviewRead:
        try:
            require_publisher(current, fresh, payload)
        except AccessError as error:
            return AssignmentPostPreviewRead(
                conversation_id=payload.conversation_id,
                assignment_id=payload.assignment_id,
                confirmation_available=False,
                conflicts=[
                    {
                        "code": error.code,
                        "reason": error.reason or "system_post_unavailable",
                        "context": error.context or {},
                    }
                ],
            )
        description = describe_source(
            current, fresh, "school_assignments", payload.assignment_id
        )
        return AssignmentPostPreviewRead(
            conversation_id=payload.conversation_id,
            assignment_id=payload.assignment_id,
            confirmation_available=True,
            revision=post_revision(current, fresh, payload),
            display_title=description["display_title"] if description else None,
            context=description["context"] if description else None,
        )

    return current.transaction(actor, "communication.use", read)


@router.post("/assignment-published", response_model=SystemPostRead, status_code=201)
def post_assignment(
    payload: PublishAssignmentPost, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_publisher(current, fresh, payload)

        def apply() -> dict[str, Any]:
            if (
                payload.expected_revision is not None
                and payload.expected_revision != post_revision(current, fresh, payload)
            ):
                reject(
                    "stale_system_post_preview",
                    "Podklady oznámení se změnily; obnov náhled.",
                )
            require_publisher(current, fresh, payload)
            rows = current.repo.rows(
                "communication_system_posts",
                conversation_id=payload.conversation_id,
                source_type="school_assignments",
                source_id=payload.assignment_id,
                event_type="assignment_published",
            )
            if rows:
                return SystemPostRead(
                    message_id=rows[0]["message_id"],
                    conversation_id=payload.conversation_id,
                    source_id=payload.assignment_id,
                ).model_dump(mode="json")
            message = Message(
                conversation_id=payload.conversation_id,
                sent_by=fresh.user.id,
                body="Byl zveřejněn úkol.",
            )
            current.repo.add(message)
            current.repo.flush()
            post = CommunicationSystemPost(
                message_id=message.id,
                conversation_id=payload.conversation_id,
                source_type="school_assignments",
                source_id=payload.assignment_id,
                event_type="assignment_published",
                created_by=fresh.user.id,
            )
            current.repo.add(post)
            current.repo.add(
                CommunicationReference(
                    message_id=message.id,
                    source_type="school_assignments",
                    source_id=payload.assignment_id,
                )
            )
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "communication.message_sent",
                "messages",
                str(message.id),
                after={
                    "conversation_id": str(payload.conversation_id),
                    "system_post": True,
                },
                operation="created",
            )
            current.access.repo.audit(
                fresh,
                "communication.system_post_created",
                "communication_system_posts",
                str(post.id),
                after={
                    "message_id": str(message.id),
                    "source_type": post.source_type,
                    "source_id": str(post.source_id),
                },
                operation="created",
            )
            return SystemPostRead(
                message_id=message.id,
                conversation_id=payload.conversation_id,
                source_id=payload.assignment_id,
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.assignment_published_post",
            payload.conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.get(
    "/messages/{message_id}/reference", response_model=SystemReferenceRead | None
)
def read_system_reference(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> SystemReferenceRead | None:
        message = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, message["conversation_id"])
        rows = current.repo.rows("communication_system_posts", message_id=message_id)
        if not rows:
            return None
        post = rows[0]
        if message["deleted_at"] is not None or not permitted(
            current, fresh, post["source_type"], post["source_id"], False
        ):
            return SystemReferenceRead(available=False, reason="unavailable")
        description = describe_source(
            current, fresh, post["source_type"], post["source_id"]
        )
        if description is None:
            return SystemReferenceRead(available=False, reason="unavailable")
        return SystemReferenceRead(
            available=True,
            source_type=post["source_type"],
            source_id=post["source_id"],
            display_title=description["display_title"],
            context=description["context"],
            open_target=description["open_target"],
        )

    return current.transaction(actor, "communication.use", read)
