from typing import Any

from sqlmodel import Session

from bod_core.domain.resource import Resource
from bod_core.domain.schemas import DomainInput
from bod_core.domain.service import DomainService
from bod_core.domain.workflows import record_revision

from .models import DataPolicy
from .schemas import PolicyRead


def service(session: Session) -> DomainService:
    return DomainService(
        session,
        Resource(
            "data_policies",
            DataPolicy,
            DomainInput,
            DomainInput,
            PolicyRead,
            "audit.read",
        ),
    )


def policy_view(dataset: str, row: dict[str, Any] | None) -> dict[str, Any]:
    data = row or {"dataset": dataset}
    return data | {"configured": row is not None, "revision": record_revision(data)}
