from uuid import UUID

from sqlalchemy import delete, update
from sqlmodel import col

from bod_core.access.schemas import IssuedAccount
from bod_core.access.service import AccessContext, AccessService
from bod_core.domain.service import require
from bod_core.security import generate_password, get_password_hash
from bod_core.users.models import utcnow

from .history import alert
from .models import IdentityToken, MfaCredential, Passkey, SchoolLogin


def recover(
    service: AccessService, user_id: UUID, actor: AccessContext | None
) -> IssuedAccount:
    repo = service.repo
    user = repo.user(user_id, lock=True)
    require(user.is_active and not user.activation_pending, "Účet není aktivní.")
    password = generate_password()
    user.hashed_password = get_password_hash(password)
    user.must_change_password = True
    user.updated_at = utcnow()
    repo.revoke_sessions(user.id)
    for model in (MfaCredential, Passkey, SchoolLogin):
        repo.db.execute(delete(model).where(col(model.user_id) == user.id))
    repo.db.execute(
        update(IdentityToken)
        .where(
            col(IdentityToken.user_id) == user.id,
            col(IdentityToken.consumed_at).is_(None),
        )
        .values(consumed_at=utcnow())
    )
    repo.audit(actor, "identity.recovered", "users", str(user.id))
    alert(service, user.id, "identity.recovered")
    result = IssuedAccount(user=service.present_user(user), temporary_password=password)
    repo.commit()
    return result
