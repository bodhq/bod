"""Místní schválení deklarativních mapování CSV bez načítání cizího kódu."""

import argparse
import json
import os
from pathlib import Path
from typing import Annotated, Literal, Self
from uuid import UUID

from bod_core.operations.service import digest
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

Name = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_-]{0,39}$")]
Header = Annotated[str, Field(min_length=1, max_length=100, pattern=r"^[^;\r\n]+$")]
Origin = Annotated[str, Field(pattern=r"^(oci|https)://[a-zA-Z0-9./:_-]{1,200}$")]


class MappingSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    publisher: Name
    origin: Origin
    profile_id: Name
    contract_version: Literal[1]
    purpose: Literal["person_records"]
    format: Literal["csv"]
    revision: int = Field(ge=1)
    core_version: str = Field(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$")
    dependencies: list[Name] = Field(min_length=1, max_length=20)
    permissions: list[str] = Field(min_length=2, max_length=2)
    columns: dict[str, Header]

    @model_validator(mode="after")
    def check_mapping(self) -> Self:
        if (
            self.profile_id == "school-person-csv"
            or self.publisher == "bodhq"
            or "school" not in self.dependencies
            or len(set(self.dependencies)) != len(self.dependencies)
            or set(self.permissions) != {"school.manage", "people.manage"}
            or set(self.columns) != {"external_id", "first_name", "last_name", "role"}
            or len(set(self.columns.values())) != 4
        ):
            raise ValueError("Nepodporované mapování osob.")
        return self


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    decision_id: UUID
    reviewed_at: AwareDatetime
    profile_id: Name
    action: Literal["approve", "revoke"]
    approved_digest: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    profile: MappingSpec | None = None

    @model_validator(mode="after")
    def check_decision(self) -> Self:
        if self.action == "approve":
            if (
                not self.profile
                or self.profile_id != self.profile.profile_id
                or self.approved_digest != digest(self.profile.model_dump())
            ):
                raise ValueError("Schválení neodpovídá profilu.")
        elif self.profile is not None or self.approved_digest is not None:
            raise ValueError("Odvolání nesmí přidělit nový profil.")
        return self


class Decisions(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    publishers: dict[Name, Origin]
    decisions: list[Decision] = Field(max_length=10000)

    def approved(self) -> list[Decision]:
        seen: set[UUID] = set()
        latest: dict[str, Decision] = {}
        for item in self.decisions:
            previous = latest.get(item.profile_id)
            if item.decision_id in seen or (
                previous and previous.reviewed_at >= item.reviewed_at
            ):
                raise ValueError("Nejednoznačné pořadí rozhodnutí.")
            seen.add(item.decision_id)
            latest[item.profile_id] = item
        return [
            item
            for item in latest.values()
            if item.profile
            and self.publishers.get(item.profile.publisher) == item.profile.origin
        ]


def load_decisions(path: Path) -> list[Decision]:
    with path.open("rb") as stream:
        raw = stream.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError("Příliš velký seznam rozhodnutí.")
    return Decisions.model_validate_json(raw).approved()


def local_approvals() -> list[Decision]:
    path = os.environ.get("BOD_IMPORT_APPROVALS")
    if not path:
        return []
    try:
        return load_decisions(Path(path))
    except (OSError, ValueError):
        # nedostupny nebo neplatny seznam nikdy neotevre pristup k profilu
        return []


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Zkontroluje seznam rozhodnutí nebo vypočítá otisk návrhu."
    )
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--inspect", type=Path, help="Návrh mapování v JSON.")
    choice.add_argument("--check", type=Path, help="Místní seznam rozhodnutí v JSON.")
    args = parser.parse_args()
    try:
        if args.inspect:
            spec = MappingSpec.model_validate_json(args.inspect.read_bytes())
            print(json.dumps({"digest": digest(spec.model_dump())}))
        else:
            print(json.dumps({"approved": len(load_decisions(args.check))}))
    except (OSError, ValueError):
        parser.error("Zkontrolujte formát, otisk a pořadí rozhodnutí.")


if __name__ == "__main__":
    main()
