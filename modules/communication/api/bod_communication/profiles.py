from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from sqlalchemy import select


def avatar_read_permission(
    repo: DomainRepository, actor: AccessContext, account_id: UUID
) -> str | None:
    if "communication.use" not in actor.permissions:
        return None
    members = repo.table("conversation_members")
    viewer = members.alias("avatar_viewer")
    accessible = repo.db.execute(
        select(1)
        .select_from(
            members.join(viewer, viewer.c.conversation_id == members.c.conversation_id)
        )
        .where(
            members.c.user_id == account_id,
            members.c.removed_at.is_(None),
            viewer.c.user_id == actor.user.id,
            viewer.c.removed_at.is_(None),
        )
        .limit(1)
    ).first()
    return "communication.use" if accessible else None
