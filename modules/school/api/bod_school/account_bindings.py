from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, instant
from bod_core.modules import table_available
from bod_core.users.models import utcnow
from sqlalchemy import MetaData, Table, inspect, select, update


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


def review_timetable_access(repo: DomainRepository) -> dict[str, int | None]:
    # pri kontrole starsich oprav nevypisujeme identifikatory ani obsah auditu
    events = repo.table("audit_events")
    repairs = repo.db.execute(
        select(events.c.created_at, events.c.before_data, events.c.after_data)
        .where(
            events.c.event_code.in_(
                ["registry.account_repaired", "registry.person_identity_linked"]
            )
        )
        .order_by(events.c.created_at)
        .execution_options(yield_per=500)
    )
    changed: dict[UUID, datetime] = {}
    incomplete = 0
    for created, before, after in repairs:
        if not isinstance(after, dict) or not after.get("account_id"):
            incomplete += 1
            continue
        if (
            isinstance(before, dict)
            and before.get("person_id")
            and before["person_id"] == after.get("target_person_id")
        ):
            continue
        try:
            changed[UUID(str(after["account_id"]))] = instant(created)
        except ValueError:
            incomplete += 1
    result: dict[str, int | None] = {
        "accounts_with_changes": len(changed),
        "events_without_account": incomplete,
    }
    now = utcnow()
    for name in ("timetable_calendar_subscriptions", "timetable_read_grants"):
        table = timetable_binding(repo, name)
        if table is None:
            result[name] = None
            continue
        grants = name == "timetable_read_grants"
        owner = table.c.user_id if grants else table.c.owner_id
        query = select(owner, table.c.created_at).where(table.c.revoked_at.is_(None))
        if grants:
            query = query.where(table.c.ends_at > now)
        result[name] = sum(
            uid in changed and instant(issued) <= changed[uid]
            for uid, issued in repo.db.execute(query.execution_options(yield_per=500))
        )
    return result
