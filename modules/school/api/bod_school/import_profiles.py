from importlib.metadata import version
from typing import Literal

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.modules import enabled
from bod_core.operations.service import digest
from pydantic import Field

from .imports import CsvImportPreview
from .profile_approvals import local_approvals


class MigrationProfile(DomainRead):
    publisher: str = "bodhq"
    origin: str = "built_in"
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
        core_version=version("bod-core"),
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


class ProfileDescription(DomainRead):
    profile: MigrationProfile
    approval_digest: str


def profile_choices(actor: AccessContext) -> list[ProfileDescription]:
    builtin = migration_profile()
    authorize(
        set(builtin.permissions) <= actor.permissions,
        "Chybí oprávnění k importu osob.",
    )
    descriptions = [
        ProfileDescription(
            profile=builtin, approval_digest=digest(builtin.model_dump())
        )
    ]
    for decision in local_approvals():
        spec = decision.profile
        if spec is None:
            continue
        # odlisny zdroj zabrani spojeni cizich externich klicu
        profile = MigrationProfile(
            **spec.model_dump(),
            source=f"bod-profile:{spec.publisher}:{spec.profile_id}",
        )
        descriptions.append(
            ProfileDescription(
                profile=profile,
                approval_digest=digest([decision.decision_id, profile.model_dump()]),
            )
        )
    core = version("bod-core")
    return [
        choice
        for choice in descriptions
        if choice.profile.core_version == core
        and set(choice.profile.permissions) <= actor.permissions
        and all(enabled(module) for module in choice.profile.dependencies)
    ]


def current_approval(
    actor: AccessContext, profile_id: str, approved_digest: str
) -> bool:
    return any(
        item.profile.profile_id == profile_id
        and item.approval_digest == approved_digest
        for item in profile_choices(actor)
    )


def checked_mapping(
    actor: AccessContext, selection: ProfileSelection
) -> CsvImportPreview:
    choice = next(
        (
            item
            for item in profile_choices(actor)
            if item.profile.profile_id == selection.profile_id
        ),
        None,
    )
    require(
        choice is not None, "Profil není dostupný.", reason="import_profile_unsupported"
    )
    assert choice is not None
    profile = choice.profile
    require(
        selection.contract_version == profile.contract_version
        and selection.profile_id == profile.profile_id
        and selection.revision == profile.revision,
        "Nepodporovaná verze profilu.",
        reason="import_profile_unsupported",
    )
    require(
        selection.approved_digest == choice.approval_digest,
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
