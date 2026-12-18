import argparse
from datetime import timedelta

from bod_core.audit.models import AuditEvent
from bod_core.auth.models import IdentityDelivery, IdentityRateBucket, IdentityToken
from bod_core.config import settings
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.media.models import MediaFile
from bod_core.media.storage import MediaStorage
from bod_core.modules import run_hooks
from bod_core.notifications.models import NotificationEvent
from bod_core.notifications.service import RETENTION_DAYS, recover
from bod_core.users.models import utcnow
from sqlalchemy import select
from sqlmodel import Session, col


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Obnoví doručení oznámení a uklidí expirovaná oznámení "
            "a nepřipojené přílohy."
        )
    )
    parser.add_argument("--backfill-notifications", action="store_true")
    options = parser.parse_args()
    storage = MediaStorage(settings.media_root)
    removed = []
    with Session(engine) as session:
        repo = DomainRepository(session)
        repo.lock_school(shared=False)
        repo.lock_records("notification-recovery")
        if options.backfill_notifications:
            cutoff = utcnow() - timedelta(days=RETENTION_DAYS)
            events = session.scalars(
                select(AuditEvent)
                .where(col(AuditEvent.created_at) >= cutoff)
                .order_by(col(AuditEvent.created_at), col(AuditEvent.id))
            )
            for event in events:
                run_hooks("audit.recorded", session, event)
        recover(repo)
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
