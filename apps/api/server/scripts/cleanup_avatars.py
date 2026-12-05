"""Úklid souborů bez vazby na účet (například po pádu při nahrávání)."""

from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.database import engine
from bod_core.users.avatar_service import AvatarService
from server.database import init_db
from sqlmodel import Session


def main() -> None:
    init_db()
    with Session(engine) as session:
        service = AvatarService(AccessService(AccessRepository(session)))
        removed = service.clean_orphans()
    print(f"Odstraněno osiřelých profilových fotek: {removed}")


if __name__ == "__main__":
    main()
