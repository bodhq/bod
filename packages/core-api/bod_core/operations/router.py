from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import service
from bod_core.modules import hook_results
from fastapi import APIRouter, Depends

from .models import CommandRecord

router = APIRouter(
    prefix="/operations",
    tags=["operation acknowledgements"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CommandAcknowledgement(DomainRead):
    command_id: UUID
    namespace: Literal["core", "timetable"]
    status: Literal["committed", "unknown"]
    committed_at: datetime | None = None
    operation: str | None = None
    request_fingerprint: str | None = None


@router.get("/commands/{command_id}", response_model=CommandAcknowledgement)
def command_status(
    command_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    namespace: Literal["core", "timetable"] = "core",
) -> object:
    current = service(session, "core_commands", CommandRecord, "profile.self.read")

    def read(fresh: AccessContext) -> CommandAcknowledgement:
        rows = (
            current.repo.rows(
                "core_commands", actor_id=fresh.user.id, command_id=command_id
            )
            if namespace == "core"
            else [
                row
                for result in hook_results(
                    "operations.acknowledge", current.repo, fresh, command_id
                )
                for row in result
            ]
        )
        row = rows[0] if rows else None
        return CommandAcknowledgement(
            command_id=command_id,
            namespace=namespace,
            status="committed" if row else "unknown",
            committed_at=row["created_at"] if row else None,
            operation=row["operation"] if row else None,
            request_fingerprint=row["request_hash"] if row else None,
        )

    return current.transaction(actor, "profile.self.read", read)
