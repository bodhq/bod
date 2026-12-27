"""cteni oddeleneho prehledu skoly bez importu komunitnich balicku."""

import json
import socket
import time
import unicodedata
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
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


class CommunityItem(CommunitySummary):
    form_plan: Fingerprint | None = None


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
    run_form: bool = False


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


def visible_modules(context: CurrentContextDep) -> tuple[str, list[CommunityItem]]:
    view_file = settings.community_view_file
    policy_file = settings.community_visibility_file
    if (
        not view_file
        or not policy_file
        or "school.manage" not in context.permissions
        or context.user.must_change_password
        or context.mfa_setup_required
    ):
        return "", []
    # oba dokumenty spravuje skola mimo dosah modulu, cteme je pri kazdem pozadavku
    try:
        policy = Visibility.model_validate_json(read_document(policy_file), strict=True)
        view = SchoolView.model_validate_json(read_document(view_file), strict=True)
    except (OSError, ValueError):
        return "", []
    if (
        policy.school != view.school
        or policy.plan != view.plan
        or view.core != core_version
        or not 0 <= time.time() - view.checked < 86400
    ):
        return "", []
    visible = [
        grant
        for grant in policy.grants
        if grant.user == context.user.id
        and grant.role == context.active_role_code
        and grant.permission in context.permissions
    ]
    directory = settings.community_worker_directory
    items = []
    for module in view.modules:
        grants = [grant for grant in visible if grant.module == module.id]
        if not grants:
            continue
        item = CommunityItem.model_validate(module.model_dump())
        if directory and any(grant.run_form for grant in grants):
            path = directory / f"{module.id}.sock"
            if not path.is_symlink() and path.is_socket():
                item.form_plan = view.plan
        items.append(item)
    return view.school, items


@router.get("/community", response_model_exclude_none=True)
def community_modules(
    context: CurrentContextDep, response: Response
) -> list[CommunityItem]:
    response.headers["Cache-Control"] = "private, no-store"
    return visible_modules(context)[1]


class CommunityFormRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    module: Identifier
    version: str = Field(max_length=40)
    plan: Fingerprint
    values: dict[str, Annotated[str, Field(max_length=8192)]] | None = Field(
        default=None, max_length=12
    )


class CommunityFormField(BaseModel):
    label: str
    choices: list[str] | None = None
    type: Literal["identifiers"] | None = None


class CommunityFormResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Literal["form.v1"] | None = None
    inputs: dict[str, CommunityFormField] | None = None
    outputs: dict[str, str]
    data: dict[str, str | int | list[str | int]] | None = None


def authorize_form(context: CurrentContextDep, request: CommunityFormRequest) -> str:
    school, items = visible_modules(context)
    if not any(
        item.id == request.module
        and item.version == request.version
        and item.form_plan == request.plan
        for item in items
    ):
        raise AccessError("forbidden", "Spuštění úlohy není povoleno.")
    return school


@router.post("/community/form", response_model_exclude_none=True)
def community_form(
    request: CommunityFormRequest, context: CurrentContextDep, response: Response
) -> CommunityFormResponse:
    response.headers["Cache-Control"] = "private, no-store"
    school = authorize_form(context, request)
    directory = settings.community_worker_directory
    if not directory:
        raise AccessError("forbidden", "Úloha není dostupná.")
    # predavame jen vazbu sestavy a hodnoty formularu, bez identity a relace
    packet = (
        json.dumps(
            {
                "school": school,
                "plan": request.plan,
                "selection": f"{request.module}@{request.version}",
                "values": request.values,
            },
            ensure_ascii=False,
        ).encode()
        + b"\n"
    )
    try:
        if len(packet) > 262144:
            raise ValueError
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(2)
            client.connect(str(directory / f"{request.module}.sock"))
            client.sendall(packet)
            client.settimeout(100)
            with client.makefile("rb") as stream:
                raw = stream.read(262145)
        if len(raw) > 262144:
            raise ValueError
        result = CommunityFormResponse.model_validate_json(raw, strict=True)
        if request.values is None:
            if (
                result.format != "form.v1"
                or not result.inputs
                or result.data is not None
            ):
                raise ValueError
        elif result.data is None or result.data.keys() != result.outputs.keys():
            raise ValueError
    except (ValueError, OSError) as exc:
        raise AccessError("invalid_request", "Úlohu nelze dokončit.") from exc
    if authorize_form(context, request) != school:
        raise AccessError("forbidden", "Sestava školy se změnila.")
    return result
