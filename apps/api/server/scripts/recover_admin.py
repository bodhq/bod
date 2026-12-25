"""Nouzová obnova správce pouze v místním terminálu serveru školy."""

import argparse
import sys

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
from bod_core.auth.recovery import recover
from bod_core.database import engine
from bod_core.users.repository import UserRepository
from sqlmodel import Session


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("username")
    args = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        parser.error("Použijte interaktivní terminál bez přesměrování.")
    print("Zrušíte všechny relace, klíče, školní propojení a druhý faktor správce.")
    if input("Po ověření totožnosti zopakujte uživatelské jméno: ") != args.username:
        parser.error("Obnova byla zrušena.")
    with Session(engine) as db:
        repo = AccessRepository(db)
        repo.lock_management()
        user = UserRepository(db).get_by_username(args.username, lock=True)
        if not user or not user.is_active or "admin" not in repo.role_codes(user.id):
            parser.error("Aktivní účet správce nebyl nalezen.")
        issued = recover(AccessService(repo), user.id, None)
        print("Dočasné heslo:", issued.temporary_password)


if __name__ == "__main__":
    main()
