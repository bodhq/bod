"""Spusť uv run python -m server.scripts.bootstrap_admin [--username root]."""

import argparse

from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.database import engine
from server.database import init_db
from sqlmodel import Session


def main() -> None:
    parser = argparse.ArgumentParser(description="Vytvoří prvního správce bod.")
    parser.add_argument("--username", default="root")
    args = parser.parse_args()
    # Při vydávání hesla nesmí SQL logging vypsat parametry dotazů.
    engine.echo = False
    init_db()
    with Session(engine) as session:
        issued = AccessService(AccessRepository(session)).bootstrap(args.username)
    if issued is None:
        print("Správce již existuje. Žádný účet ani heslo se nezměnily.")
        return
    print(f"Uživatel: {issued.user.username}")
    print(f"Dočasné heslo: {issued.temporary_password}")
    print(
        "Při prvním přihlášení je nutná změna hesla. Heslo bezpečně předejte správci."
    )


if __name__ == "__main__":
    main()
