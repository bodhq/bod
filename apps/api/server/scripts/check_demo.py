import argparse
import json
from typing import Any

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
from bod_core.auth.mfa import cipher
from bod_core.auth.models import AuthSession
from bod_core.config import settings
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.exceptions import AppException
from bod_core.migrations import module_upgrades
from bod_core.modules import installed
from bod_core.users.models import User
from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, col, select

ACCOUNTS = {
    "manager": "skola.admin",
    "teacher": "skola.ucitel01",
    "student": "skola.zak001",
    "parent": "skola.rodic01",
}
REQUIRED = {
    "manager": {"registry.manage", "people.manage", "school.manage", "accounts.issue"},
    "teacher": {"communication.use", "classbook.read"},
    "student": {"communication.use", "classbook.read"},
    "parent": {"classbook.read"},
}


def account_status(db: Session, kind: str, username: str) -> dict[str, Any]:
    user = db.exec(
        select(User).where(col(User.username) == username.strip().lower())
    ).first()
    if not user:
        return {"ready": False, "reason": "account_missing"}
    if not user.is_active or user.activation_pending or user.must_change_password:
        return {"ready": False, "reason": "activation_or_password_required"}
    access = AccessService(AccessRepository(db))
    candidates: list[dict[str, Any]] = []
    for role in access.repo.role_codes(user.id):
        # aktivni role se posuzuji samostatne bez ulozeni relace
        actor = access.context(
            user, AuthSession(user_id=user.id, active_role_code=role)
        )
        if kind != "manager" and actor.context_type != kind:
            continue
        missing = REQUIRED[kind] - actor.permissions
        if (
            kind == "manager"
            and not {"accounts.roles.assign", "roles.manage"} & actor.permissions
        ):
            missing.add("accounts.roles.assign|roles.manage")
        candidates.append(
            {
                "ready": not missing,
                "missing": sorted(missing),
                "mfa_setup_required": actor.mfa_setup_required,
            }
        )
    if not candidates:
        return {"ready": False, "reason": "school_role_missing"}
    result = min(candidates, key=lambda row: len(row["missing"]))
    if kind == "parent" and result["ready"]:
        from bod_school.parent_access import ParentAccessSnapshot

        grants = ParentAccessSnapshot(DomainRepository(db), user.person_id or user.id)
        if not grants.students(day=grants.today):
            return {"ready": False, "reason": "parent_read_grant_missing"}
    return result


def database_status(db: Session, accounts: dict[str, str]) -> dict[str, Any]:
    db.execute(text("SET TRANSACTION READ ONLY"))
    db.execute(text("SET LOCAL statement_timeout = '5s'"))
    schema = inspect(db.connection())
    if not schema.has_table("bod_modules"):
        return {"ready": False, "reason": "database_uninitialized"}
    versions = dict(
        db.execute(text("SELECT module, revision FROM bod_modules")).tuples().all()
    )
    changes = {}
    for module in ("core", *installed):
        expected = 1 + len(module_upgrades(module))
        if versions.get(module) != expected:
            changes[module] = {"expected": expected, "actual": versions.get(module)}
    missing = sorted({"school", "communication", "classbook"} - set(installed))
    if changes or missing:
        return {"ready": False, "revisions": changes, "missing_modules": missing}
    if not schema.has_table("registry_reporting_records") or not schema.has_table(
        "registry_students"
    ):
        return {"ready": False, "reason": "registry_schema_missing"}
    populated = bool(db.scalar(text("SELECT EXISTS (SELECT 1 FROM registry_students)")))
    checks = {kind: account_status(db, kind, name) for kind, name in accounts.items()}
    return {
        "ready": populated and all(item["ready"] for item in checks.values()),
        "accounts": checks,
        "registry_populated": populated,
    }


def report(accounts: dict[str, str], email: bool = False) -> dict[str, Any]:
    try:
        cipher()
        key = True
    except AppException:
        key = False
    smtp = bool(settings.smtp_host and settings.smtp_sender)
    try:
        with Session(engine) as db:
            database = database_status(db, accounts)
    except SQLAlchemyError:
        database = {"ready": False, "reason": "database_check_failed"}
    return {
        "ready": database["ready"] and key and (not email or smtp),
        "database": database,
        "credential_key_valid": key,
        "smtp_configured": smtp,
        "email_required": email,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Kontrola školního dema bez změn v databázi."
    )
    for kind, name in ACCOUNTS.items():
        parser.add_argument("--" + kind, default=name)
    parser.add_argument(
        "--email", action="store_true", help="Vyžadovat nastavení SMTP."
    )
    args = parser.parse_args()
    result = report({kind: getattr(args, kind) for kind in ACCOUNTS}, args.email)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result["ready"] else 1)


if __name__ == "__main__":
    main()
