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
from bod_core.media.models import MediaFile, MediaLink  # noqa: F401
from bod_core.modules import register_models
from bod_core.notifications.models import (  # noqa: F401
    Notification,
    NotificationEvent,
    NotificationPreference,
    PushDelivery,
)
from bod_core.operations.models import (  # noqa: F401
    CommandRecord,
    OperationPlan,
    SchoolConfiguration,  # noqa: F401
)
from bod_core.people.models import Person  # noqa: F401
from bod_core.privacy.models import DataPolicy  # noqa: F401
from bod_core.users.models import User  # noqa

register_models()

engine = create_engine(settings.database_url, echo=False, hide_parameters=True)


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
