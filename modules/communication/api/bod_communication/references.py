from datetime import timedelta
from typing import Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.models import AuthSession
from bod_core.domain.links import RecordTarget
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService
from bod_core.media.service import permitted
from bod_core.operations.schemas import IdempotentCommand
from bod_core.users.models import User, utcnow
from pydantic import Field

from .attachments import ReferenceType
from .projections import SourceContext, SourceDescription
from .schemas import ConversationParticipant
from .service import require_writable_conversation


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
    display_title: str | None = None
    context: SourceContext | None = None
    open_target: RecordTarget | None = None
    blocked_reason: str | None = None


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
    display_title: str | None = None
    context: SourceContext | None = None
    open_target: RecordTarget | None = None
    allowed_actions: list[Literal["open"]] = Field(default_factory=list)


class ReferenceSource(SourceDescription):
    source_type: ReferenceType
    source_id: UUID
    status: str | None = None


class ReferenceSourcePage(DomainRead):
    sources: list[ReferenceSource]
    has_more: bool
    offset: int
    limit: int


class ReferenceDestination(DomainRead):
    display_title: str
    participants: list[ConversationParticipant]
    open_target: RecordTarget
    conversation_id: UUID
    kind: str
    title: str | None


class ReferenceDestinationPage(DomainRead):
    conversations: list[ReferenceDestination]
    has_more: bool
    offset: int
    limit: int
