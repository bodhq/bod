from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.media.models import MediaLink
from bod_core.users.models import utcnow

from .fields import field_require


def answer_files(
    fields: list[dict[str, Any]], answers: dict[str, Any]
) -> dict[str, list[UUID]]:
    return {
        field["id"]: [UUID(value) for value in answers.get(field["id"]) or []]
        for field in fields
        if field["type"] == "file"
    }


def validate_answer_files(
    repo: DomainRepository,
    actor: AccessContext,
    fields: list[dict[str, Any]],
    answers: dict[str, Any],
) -> None:
    for identity, files in answer_files(fields, answers).items():
        for file_id in files:
            rows = repo.rows("media_files", id=file_id)
            field_require(
                bool(rows) and rows[0]["uploaded_by"] == actor.user.id,
                identity,
                "form_answer_file_unavailable",
                file_id=str(file_id),
            )
            field_require(
                instant(rows[0]["expires_at"]) > utcnow()
                or bool(repo.rows("media_links", file_id=file_id)),
                identity,
                "form_answer_file_expired",
                file_id=str(file_id),
            )


def link_answer_files(
    repo: DomainRepository,
    actor: AccessContext,
    fields: list[dict[str, Any]],
    answers: dict[str, Any],
    source_type: str,
    source_id: UUID,
) -> None:
    for files in answer_files(fields, answers).values():
        for file_id in files:
            if not repo.rows(
                "media_links",
                file_id=file_id,
                source_type=source_type,
                source_id=source_id,
            ):
                repo.add(
                    MediaLink(
                        file_id=file_id,
                        source_type=source_type,
                        source_id=source_id,
                        created_by=actor.user.id,
                    )
                )
                repo.flush()
