import argparse
import json
from datetime import datetime, timedelta

from bod_core.auth.history import HISTORY_DAYS
from bod_core.auth.models import (
    IdentityDelivery,
    IdentityRateBucket,
    IdentityToken,
    LoginHistory,
)
from bod_core.config import settings
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.domain.workflows import record_revision
from bod_core.media.models import MediaFile
from bod_core.media.storage import MediaStorage
from bod_core.modules import hook_results, run_hooks
from bod_core.notifications.models import NotificationEvent
from bod_core.notifications.service import RETENTION_DAYS, recover
from bod_core.users.models import utcnow
from sqlalchemy import func, select, text
from sqlmodel import Session

# historie tymu cte audit primo, u starych rozvrhu muze chybet cast prevodu
PROTECTED_HISTORY = (
    "communication_team_members",
    "communication_channel_permissions",
    "lesson_changes",
    "timetable_versions",
)


PROTECTED_EVENTS = (
    "registry.account_repaired",
    "registry.person_identity_linked",
    "privacy.audit_batch",
)


def audit_retention_preview(
    session: Session, as_of: datetime | None = None
) -> dict[str, object]:
    repo = DomainRepository(session)
    policies = repo.table("data_policies")
    events = repo.table("audit_events")
    now = as_of or utcnow()
    policy = (
        session.execute(select(policies).where(policies.c.dataset == "core.audit"))
        .mappings()
        .one_or_none()
    )
    days = policy["retention_days"] if policy else None
    report: dict[str, object] = {
        "dataset": "core.audit",
        "as_of": now.isoformat(),
        "policy_revision": record_revision(dict(policy)) if policy else None,
        "policy_reviewed_at": instant(policy["reviewed_at"]).isoformat()
        if policy
        else None,
        "retention_days": days,
        "status": "policy_missing" if policy is None else "duration_unspecified",
        "older_than_policy": None,
        "holds_checked": False,
        "backups_checked": False,
        "deleted": 0,
    }
    if days is None:
        return report
    if not 1 <= days <= 36500:
        report["status"] = "invalid_duration"
        return report

    cutoff = now - timedelta(days=days)
    recovery_start = now - timedelta(days=RETENTION_DAYS)
    counts = session.execute(
        select(
            events.c.entity_type,
            func.count().label("total"),
            func.count()
            .filter(events.c.event_code.in_(PROTECTED_EVENTS))
            .label("repairs"),
            func.count().filter(events.c.created_at >= recovery_start).label("recent"),
        )
        .where(events.c.created_at < cutoff)
        .group_by(events.c.entity_type)
        .order_by(events.c.entity_type)
    ).all()
    # prekroceni lhuty samo o sobe neznamena souhlas s vymazem
    report.update(
        status="preview_only",
        cutoff=cutoff.isoformat(),
        older_than_policy=sum(row.total for row in counts),
        within_notification_window=sum(row.recent for row in counts),
        protected_history=sum(
            (row.total if row.entity_type in PROTECTED_HISTORY else row.repairs)
            for row in counts
        ),
        notification_window_days=RETENTION_DAYS,
        by_entity_type={row.entity_type: row.total for row in counts},
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Obnoví doručení oznámení a uklidí expirovaná oznámení "
            "a nepřipojené přílohy."
        )
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--backfill-notifications", action="store_true")
    mode.add_argument(
        "--audit-retention-preview",
        action="store_true",
        help="Pouze spočítá auditní události starší než nastavená lhůta. Nic nemaže.",
    )
    mode.add_argument(
        "--account-access-preview",
        action="store_true",
        help="Spočítá neodvolané přístupy vydané před opravou účtu. Nic nemění.",
    )
    options = parser.parse_args()
    if options.account_access_preview:
        with Session(engine) as session:
            session.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            )
            reports = hook_results(
                "maintenance.account_access", DomainRepository(session)
            )
            if not reports:
                parser.error("Kontrola vyžaduje zapnutou školní agendu.")
            print(json.dumps({"access_reviews": reports}, sort_keys=True))
        return
    if options.audit_retention_preview:
        with Session(engine) as session:
            print(json.dumps(audit_retention_preview(session), ensure_ascii=False))
        return
    storage = MediaStorage(settings.media_root)
    removed = []
    with Session(engine) as session:
        repo = DomainRepository(session)
        repo.lock_school(shared=False)
        repo.lock_records("notification-recovery")
        if options.backfill_notifications:
            run_hooks("notification.backfill", repo)
        recover(repo)
        from sqlalchemy import delete
        from sqlmodel import col

        session.execute(
            delete(LoginHistory).where(
                col(LoginHistory.created_at) <= utcnow() - timedelta(days=HISTORY_DAYS)
            )
        )
        run_hooks("maintenance.cleanup", session)
        for file in repo.rows("media_files"):
            if instant(file["expires_at"]) < utcnow() and not repo.rows(
                "media_links", file_id=file["id"]
            ):
                removed.append(file["storage_key"])
                repo.remove(repo.entity(MediaFile, {"id": file["id"]}))
        for notification_event in repo.rows("notification_events"):
            if instant(notification_event["created_at"]) < utcnow() - timedelta(
                days=RETENTION_DAYS
            ):
                repo.remove(
                    repo.entity(NotificationEvent, {"id": notification_event["id"]})
                )
        expired_tokens = {
            t["id"]
            for t in repo.rows("identity_tokens")
            if instant(t["expires_at"]) < utcnow()
        }
        for delivery in repo.rows("identity_deliveries"):
            if delivery["token_id"] in expired_tokens:
                repo.remove(repo.entity(IdentityDelivery, {"id": delivery["id"]}))
        repo.flush()
        for identity in expired_tokens:
            repo.remove(repo.entity(IdentityToken, {"id": identity}))
        for bucket in repo.rows("identity_rate_buckets"):
            if instant(bucket["expires_at"]) < utcnow():
                repo.remove(repo.entity(IdentityRateBucket, {"key": bucket["key"]}))
        referenced = {r["storage_key"] for r in repo.rows("media_files")}
        if storage.directory.exists():
            orphan_cutoff = (utcnow() - timedelta(days=1)).timestamp()
            removed.extend(
                p.name
                for p in storage.directory.glob("*.bin")
                if p.name not in referenced and p.stat().st_mtime < orphan_cutoff
            )
        repo.commit()
    for key in set(removed):
        storage.delete(key)
    print(f"Stav: dokončeno. Odebrané nepřipojené přílohy: {len(removed)}.")


if __name__ == "__main__":
    main()
