from typing import Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService
from bod_core.modules import table_available
from bod_core.users.models import utcnow
from sqlalchemy import MetaData, Table, inspect, update


def timetable_binding(
    repo: DomainRepository,
    name: Literal["timetable_calendar_subscriptions", "timetable_read_grants"],
) -> Table | None:
    if table_available(name):
        return repo.table(name)
    # vypnuta agenda muze mit stale ulozena povereni ze starsi instalace
    connection = repo.db.connection()
    if not inspect(connection).has_table(name):
        return None
    # oddelena metadata neaktivuji modely ani dalsi tabulky vypnute agendy
    return Table(name, MetaData(), autoload_with=connection, resolve_fks=False)


def revoke_timetable_access(
    current: DomainService, actor: AccessContext, user_id: UUID
) -> None:
    repo = current.repo
    now = utcnow()
    subscriptions = timetable_binding(repo, "timetable_calendar_subscriptions")
    if subscriptions is not None:
        repo.db.execute(
            update(subscriptions)
            .where(
                subscriptions.c.owner_id == user_id,
                subscriptions.c.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
    grants = timetable_binding(repo, "timetable_read_grants")
    if grants is None:
        return
    # zahrneme i budouci povereni, ktera by zacala platit po aktivaci
    revoked = repo.db.scalars(
        update(grants)
        .where(
            grants.c.user_id == user_id,
            grants.c.revoked_at.is_(None),
            grants.c.ends_at > now,
        )
        .values(revoked_at=now, revoked_by=actor.user.id)
        .returning(grants.c.id)
    ).all()
    for grant_id in revoked:
        current.access.repo.audit(
            actor, "timetable.read_grant_revoked", grants.name, str(grant_id)
        )
