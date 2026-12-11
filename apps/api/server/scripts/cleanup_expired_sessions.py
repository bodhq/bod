from bod_core.auth.repository import AuthSessionRepository
from bod_core.auth.service import SessionCleanupService
from bod_core.database import engine
from sqlmodel import Session


def main() -> None:
    with Session(engine) as db:
        repository = AuthSessionRepository(db)
        cleanup_service = SessionCleanupService(repository)

        deleted_count = cleanup_service.remove_expired_sessions()

    print(f"Deleted {deleted_count} expired session(s).")


if __name__ == "__main__":
    main()
