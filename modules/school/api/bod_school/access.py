"""School-specific role semantics are an extension of core access management."""

from sqlmodel import Session, col, select

from .models import RoleSchoolScope

# Only role administrators may delegate personnel access.
PROTECTED_ROLE_PERMISSIONS = {
    "personnel.read",
    "personnel.write",
    "personnel.export",
    "personnel.planning",
}

CONTEXTS = {"student", "parent", "teacher"}


def get_scope(session: Session, code: str) -> str | None:
    if code in CONTEXTS:
        return code
    scope = session.get(RoleSchoolScope, code, populate_existing=True)
    return scope.school_role_code if scope else None


def get_scopes(session: Session, codes: set[str]) -> dict[str, str]:
    contexts = {code: code for code in codes & CONTEXTS}
    custom = codes - CONTEXTS
    if custom:
        for code, context in session.exec(
            select(RoleSchoolScope.role_code, RoleSchoolScope.school_role_code).where(
                col(RoleSchoolScope.role_code).in_(custom)
            )
        ):
            contexts[code] = context
    return contexts


def set_scope(session: Session, code: str, context: str | None) -> None:
    existing = session.get(RoleSchoolScope, code)
    if existing is not None:
        session.delete(existing)
        session.flush()
    if context in CONTEXTS:
        session.add(RoleSchoolScope(role_code=code, school_role_code=context))
        session.flush()
        from bod_core.access.models import UserRole
        from sqlalchemy import select

        from .people import account_role_added

        for account in session.execute(
            select(col(UserRole.user_id)).where(col(UserRole.role_code) == code)
        ).scalars():
            account_role_added(session.connection(), account, code)
