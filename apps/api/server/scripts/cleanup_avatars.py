"""Úklid souborů bez vazby na účet (například po pádu při nahrávání)."""

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
from bod_core.database import engine
from bod_core.users.service import AvatarService
from sqlmodel import Session

from server.database import init_db


def main() -> None:
    init_db()
    with Session(engine) as session:
        service = AvatarService(AccessService(AccessRepository(session)))
        removed = service.clean_orphans()
    print(f"Odstraněno osiřelých profilových fotek: {removed}")


if __name__ == "__main__":
    main()
