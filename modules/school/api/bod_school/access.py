"""School-specific role semantics are an extension of core access management."""

from sqlmodel import Session

from .models import RoleSchoolScope

CONTEXTS = {"student", "parent", "teacher"}


def get_scope(session: Session, code: str) -> str | None:
    if code in CONTEXTS:
        return code
    scope = session.get(RoleSchoolScope, code, populate_existing=True)
    return scope.school_role_code if scope else None


def set_scope(session: Session, code: str, context: str | None) -> None:
    existing = session.get(RoleSchoolScope, code)
    if existing is not None:
        session.delete(existing)
        session.flush()
    if context in CONTEXTS:
        session.add(RoleSchoolScope(role_code=code, school_role_code=context))
