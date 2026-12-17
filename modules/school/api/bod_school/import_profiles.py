from importlib.metadata import version
from typing import Literal

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.operations.service import digest
from pydantic import Field

from .imports import CsvImportPreview


class MigrationProfile(DomainRead):
    contract_version: Literal[1] = 1
    profile_id: str
    revision: int
    core_version: str
    permissions: list[str]
    dependencies: list[str]
    columns: dict[str, str]
    source: str
    format: Literal["csv"] = "csv"


class ProfileSelection(DomainInput):
    contract_version: int = Field(strict=True)
    profile_id: str
    revision: int = Field(strict=True)
    approved_digest: str
    content: str = Field(min_length=1, max_length=4 * 1024 * 1024)


def migration_profile() -> MigrationProfile:
    return MigrationProfile(
        profile_id="school-person-csv",
        revision=1,
        core_version="0.2.1",
        permissions=["school.manage", "people.manage"],
        dependencies=["school"],
        source="school-person-csv",
        columns={
            "external_id": "external_id",
            "first_name": "first_name",
            "last_name": "last_name",
            "role": "role",
        },
    )


def checked_mapping(
    actor: AccessContext, selection: ProfileSelection
) -> CsvImportPreview:
    profile = migration_profile()
    require(
        selection.contract_version == profile.contract_version
        and selection.profile_id == profile.profile_id
        and selection.revision == profile.revision
        and version("bod-core") == profile.core_version,
        "Nepodporovaná verze profilu.",
        reason="import_profile_unsupported",
    )
    require(
        selection.approved_digest == digest(profile.model_dump()),
        "Profil vyžaduje nové schválení.",
        reason="import_profile_approval_required",
    )
    authorize(
        set(profile.permissions) <= actor.permissions, "Chybí oprávnění k importu osob."
    )
    return CsvImportPreview(
        source=profile.source,
        content=selection.content,
        mode="records",
        record_type="person",
        columns=profile.columns,
    )


class ProfileDescription(DomainRead):
    profile: MigrationProfile
    approval_digest: str
