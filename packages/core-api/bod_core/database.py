from collections.abc import Generator

from sqlmodel import Session, create_engine

from bod_core.access.models import (  # noqa: F401
    Permission,
    Role,
    RolePermission,
    UserRole,
)
from bod_core.audit.models import AuditEvent  # noqa: F401
from bod_core.auth.models import AuthSession  # noqa
from bod_core.config import settings
from bod_core.modules import register_models
from bod_core.users.models import User  # noqa

register_models()

engine = create_engine(settings.database_url, echo=False, hide_parameters=True)


def init_db() -> None:
    """Inicializuje databázi a bezpečně převede starší auth schéma."""
    from bod_core.migrations import migrate

    migrate(engine)


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
