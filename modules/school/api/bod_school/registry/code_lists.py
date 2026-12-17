from datetime import date, datetime
from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class CodeListEntry(DomainInput):
    code: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=500)


class CodeListCreate(IdempotentCommand):
    code_list: str = Field(min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    version_label: str = Field(min_length=1, max_length=100)
    source_reference: str = Field(min_length=1, max_length=1000)
    valid_from: date
    valid_to: date
    entries: list[CodeListEntry] = Field(min_length=1, max_length=5000)


class CodeListRead(DomainRead):
    id: UUID
    code_list: str
    version_label: str
    source_reference: str
    valid_from: date
    valid_to: date
    entries: list[CodeListEntry]
    created_by: UUID
    created_at: datetime
    revision: str
    verified_official: bool = False
    used_for_export: bool = False


def view(row: dict[str, Any], repo: DomainRepository | None = None) -> dict[str, Any]:
    verified = bool(
        repo and repo.rows("registry_official_code_lists", version_id=row["id"])
    )
    used = False
    if repo is not None:
        collections = {
            item["id"]
            for item in repo.rows("registry_collection_preparations")
            if str(row["id"]) in item["code_list_version_ids"]
        }
        used = any(
            item["collection_id"] in collections and item["export_sha256"] is not None
            for item in repo.rows("registry_collection_snapshots")
        )
    return row | {
        "revision": record_revision(row),
        "verified_official": verified,
        "used_for_export": used,
    }
