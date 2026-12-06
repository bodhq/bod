"""Initialize permissions and the first administrator for the domain API."""

from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.database import engine
from server.database import init_db
from sqlmodel import Session


def seed_db() -> None:
    init_db()
    with Session(engine) as session:
        issued = AccessService(AccessRepository(session)).bootstrap()
        if issued:
            print(f"Správce: {issued.user.username}")
            print(f"Dočasné heslo: {issued.temporary_password}")
            print("Při prvním přihlášení je nutná změna hesla.")
        else:
            print("Katalog oprávnění je připravený; správce již existuje.")


if __name__ == "__main__":
    seed_db()
