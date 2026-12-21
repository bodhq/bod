from importlib.metadata import version
from typing import Literal

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.modules import enabled
from bod_core.operations.service import digest
from pydantic import Field

from .imports import CsvImportPreview


class MigrationProfile(DomainRead):
    publisher: Literal["bodhq"] = "bodhq"
    origin: Literal["built_in"] = "built_in"
    purpose: Literal["person_records"] = "person_records"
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


def available_profile(actor: AccessContext) -> MigrationProfile:
    profile = migration_profile()
    authorize(
        set(profile.permissions) <= actor.permissions, "Chybí oprávnění k importu osob."
    )
    require(
        version("bod-core") == profile.core_version
        and all(enabled(module) for module in profile.dependencies),
        "Profil není kompatibilní s instalací.",
        reason="import_profile_unsupported",
    )
    return profile


def checked_mapping(
    actor: AccessContext, selection: ProfileSelection
) -> CsvImportPreview:
    profile = available_profile(actor)
    require(
        selection.contract_version == profile.contract_version
        and selection.profile_id == profile.profile_id
        and selection.revision == profile.revision,
        "Nepodporovaná verze profilu.",
        reason="import_profile_unsupported",
    )
    require(
        selection.approved_digest == digest(profile.model_dump()),
        "Profil vyžaduje nové schválení.",
        reason="import_profile_approval_required",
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
