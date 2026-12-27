"""cteni oddeleneho prehledu skoly bez importu komunitnich balicku."""

import time
import unicodedata
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep
from bod_core.config import settings
from bod_core.modules import core_version
from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

router = APIRouter(prefix="/system", tags=["system"])
Fingerprint = Annotated[str, Field(pattern="^[a-f0-9]{64}$")]
Identifier = Annotated[str, Field(pattern="^[a-z][a-z0-9_]{0,99}$")]


class CommunitySummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: Identifier
    version: str = Field(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$", max_length=40)
    title: str = Field(min_length=1, max_length=160)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        # kategorie unicode nejsou prenositelne mezi validatory schematu OpenAPI
        if any(unicodedata.category(char).startswith("C") for char in value):
            raise ValueError("Název modulu obsahuje nepovolený znak.")
        return value


class BoundDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal[1]
    school: Fingerprint
    plan: Fingerprint


class SchoolView(BoundDocument):
    checked: int
    core: str
    modules: list[CommunitySummary]


class Grant(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user: UUID
    role: str
    permission: str
    module: Identifier


class Visibility(BoundDocument):
    grants: list[Grant]


def read_document(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file():
        raise ValueError("Chybí místní přehled.")
    with path.open("rb") as stream:
        content = stream.read(1048577)
    if len(content) > 1048576:
        raise ValueError("Přehled překročil limit.")
    return content


@router.get("/community")
def community_modules(
    context: CurrentContextDep, response: Response
) -> list[CommunitySummary]:
    response.headers["Cache-Control"] = "private, no-store"
    view_file = settings.community_view_file
    policy_file = settings.community_visibility_file
    if (
        not view_file
        or not policy_file
        or "school.manage" not in context.permissions
        or context.user.must_change_password
        or context.mfa_setup_required
    ):
        return []
    # oba dokumenty spravuje skola mimo dosah modulu, cteme je pri kazdem pozadavku
    try:
        policy = Visibility.model_validate_json(read_document(policy_file), strict=True)
        view = SchoolView.model_validate_json(read_document(view_file), strict=True)
    except (OSError, ValueError):
        return []
    if (
        policy.school != view.school
        or policy.plan != view.plan
        or view.core != core_version
        or not 0 <= time.time() - view.checked < 86400
    ):
        return []
    visible = {
        grant.module
        for grant in policy.grants
        if grant.user == context.user.id
        and grant.role == context.active_role_code
        and grant.permission in context.permissions
    }
    return [module for module in view.modules if module.id in visible]
