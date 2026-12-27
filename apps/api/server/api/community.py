"""cteni oddeleneho prehledu skoly bez importu komunitnich balicku."""

import json
import socket
import time
import unicodedata
from datetime import date, timedelta
from pathlib import Path
from typing import Annotated, Literal, Self
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.config import settings
from bod_core.modules import core_version, enabled
from bod_core.operations.configuration import service
from bod_core.operations.service import digest
from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .community_access import (
    DURATION,
    SummaryAccess,
    active_access,
    active_accesses,
    change_access,
)

router = APIRouter(prefix="/system", tags=["system"])
Fingerprint = Annotated[str, Field(pattern="^[a-f0-9]{64}$")]
Identifier = Annotated[str, Field(pattern="^[a-z][a-z0-9_]{0,99}$")]


class CommunitySummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: Identifier
    version: str = Field(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$", max_length=40)
    title: str = Field(min_length=1, max_length=160)
    publisher: (
        Annotated[str, Field(pattern=r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$", max_length=100)]
        | None
    ) = None
    official: bool | None = None

    @model_validator(mode="after")
    def check_origin(self) -> Self:
        if self.official and self.publisher != "bodhq":
            raise ValueError("Chybná vazba vydavatele.")
        return self

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        # kategorie unicode nejsou prenositelne mezi validatory schematu OpenAPI
        if any(unicodedata.category(char).startswith("C") for char in value):
            raise ValueError("Název modulu obsahuje nepovolený znak.")
        return value


class SummaryOffer(BaseModel):
    duration_minutes: int
    plan: Fingerprint
    approval: Fingerprint
    izo: str = Field(pattern=r"^[0-9]{9}$")
    profile: Identifier
    start: date
    end: date


class CommunityItem(CommunitySummary):
    record_summary: SummaryOffer | None = None
    summary_access: SummaryAccess | None = None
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


class RecordScope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    izo: str = Field(pattern=r"^[0-9]{9}$")
    profile: Identifier
    start: date
    end: date
    version: str = Field(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$", max_length=40)


class Grant(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user: UUID
    role: str
    permission: str
    module: Identifier
    run_form: bool = False
    record_summary: RecordScope | None = None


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


def current_policy(context: AccessContext) -> tuple[SchoolView, list[Grant]] | None:
    view_file = settings.community_view_file
    policy_file = settings.community_visibility_file
    if (
        not view_file
        or not policy_file
        or "school.manage" not in context.permissions
        or context.user.must_change_password
        or context.mfa_setup_required
    ):
        return None
    # oba dokumenty spravuje skola mimo dosah modulu, cteme je pri kazdem pozadavku
    try:
        policy = Visibility.model_validate_json(read_document(policy_file), strict=True)
        view = SchoolView.model_validate_json(read_document(view_file), strict=True)
    except (OSError, ValueError):
        return None
    if (
        policy.school != view.school
        or policy.plan != view.plan
        or view.core != core_version
        or not 0 <= time.time() - view.checked < 86400
    ):
        return None
    visible = [
        grant
        for grant in policy.grants
        if grant.user == context.user.id
        and grant.role == context.active_role_code
        and grant.permission in context.permissions
    ]
    return view, visible


def visible_modules(context: AccessContext) -> tuple[str, list[CommunityItem]]:
    policy = current_policy(context)
    if not policy:
        return "", []
    view, visible = policy
    directory = settings.community_worker_directory
    items = []
    for module in view.modules:
        grants = [grant for grant in visible if grant.module == module.id]
        if not grants:
            continue
        item = CommunityItem.model_validate(module.model_dump())
        if directory:
            path = directory / f"{module.id}.sock"
            if not path.is_symlink() and path.is_socket():
                if any(grant.run_form for grant in grants):
                    item.form_plan = view.plan
                item.record_summary = summary_offer(
                    context, view, grants, module.id, module.version
                )
        items.append(item)
    return view.school, items


@router.get("/community", response_model_exclude_none=True)
def community_modules(
    context: CurrentContextDep, response: Response, session: SessionDep
) -> list[CommunityItem]:
    response.headers["Cache-Control"] = "private, no-store"
    items = visible_modules(context)[1]
    accesses = active_accesses(
        session,
        context,
        {item.record_summary.approval for item in items if item.record_summary},
    )
    for item in items:
        if item.record_summary:
            item.summary_access = accesses.get(item.record_summary.approval)
    return items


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
    raw = exchange(
        request.module,
        {
            "school": school,
            "plan": request.plan,
            "selection": f"{request.module}@{request.version}",
            "values": request.values,
        },
    )
    try:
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


def exchange(module: str, payload: dict[str, object]) -> bytes:
    directory = settings.community_worker_directory
    if not directory:
        raise AccessError("forbidden", "Úloha není dostupná.")
    path = directory / f"{module}.sock"
    if path.is_symlink() or not path.is_socket():
        raise AccessError("forbidden", "Úloha není dostupná.")
    packet = json.dumps(payload, ensure_ascii=False).encode() + b"\n"
    try:
        if len(packet) > 262144:
            raise ValueError
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(2)
            client.connect(str(path))
            client.sendall(packet)
            client.settimeout(100)
            with client.makefile("rb") as stream:
                raw = stream.read(262145)
        if len(raw) > 262144:
            raise ValueError
        return raw
    except (ValueError, OSError) as exc:
        raise AccessError("invalid_request", "Úlohu nelze dokončit.") from exc


class SummaryRequest(BaseModel):
    approval: Fingerprint
    model_config = ConfigDict(extra="forbid")
    module: Identifier
    version: str = Field(max_length=40)
    plan: Fingerprint


class SummaryDecision(SummaryRequest):
    revoke: UUID | None


class SummaryExecution(SummaryRequest):
    access_id: UUID


class SummaryResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["empty", "overlap", "disjoint"]


def summary_offer(
    context: AccessContext,
    view: SchoolView,
    grants: list[Grant],
    module: str,
    version: str,
) -> SummaryOffer | None:
    if not enabled("school") or "registry.manage" not in context.permissions:
        return None
    selected = [item for item in view.modules if item.id == module]
    if (
        len(selected) != 1
        or selected[0].version != version
        or not selected[0].publisher
    ):
        return None
    authorized = [
        g for g in grants if g.module == module and g.record_summary is not None
    ]
    if len(authorized) != 1:
        return None
    grant = authorized[0]
    scope = grant.record_summary
    if not scope or scope.version != version or scope.start > scope.end:
        return None
    return SummaryOffer(
        duration_minutes=DURATION // timedelta(minutes=1),
        plan=view.plan,
        approval=digest(
            [
                view.school,
                view.plan,
                selected[0].model_dump(),
                context.session.id,
                grant.model_dump(),
            ]
        ),
        izo=scope.izo,
        profile=scope.profile,
        start=scope.start,
        end=scope.end,
    )


def approved_scope(
    context: AccessContext, request: SummaryRequest
) -> tuple[str, SummaryOffer]:
    policy = current_policy(context)
    if policy:
        view, grants = policy
        offer = summary_offer(context, view, grants, request.module, request.version)
        if offer and offer.plan == request.plan and offer.approval == request.approval:
            return view.school, offer
    raise AccessError("forbidden", "Souhrn není dostupný.")


@router.post("/community/record-summary/access")
def decide_summary_access(
    request: SummaryDecision,
    context: CurrentContextDep,
    session: SessionDep,
    response: Response,
) -> SummaryAccess | None:
    response.headers["Cache-Control"] = "private, no-store"
    current = service(session)

    def checked(fresh: AccessContext) -> SummaryAccess | None:
        approved_scope(fresh, request)
        result = change_access(session, fresh, request.approval, request.revoke)
        current.access.repo.audit(
            fresh,
            "community.summary_allowed" if result else "community.summary_revoked",
            "community_module",
            request.module,
        )
        return result

    return current.transaction(context, "school.manage", checked)


@router.post("/community/record-summary")
def check_record_summary(
    request: SummaryExecution,
    context: CurrentContextDep,
    session: SessionDep,
    response: Response,
) -> SummaryResult:
    response.headers["Cache-Control"] = "private, no-store"
    if not enabled("school"):
        raise AccessError("forbidden", "Souhrn není dostupný.")
    from bod_school.registry.records_v1 import RecordSnapshot, approved_snapshot

    school, scope = approved_scope(context, request)

    def authorize(fresh: AccessContext) -> None:
        access = active_access(session, fresh, request.approval)
        if (
            not access
            or access.id != request.access_id
            or approved_scope(fresh, request) != (school, scope)
        ):
            raise AccessError("forbidden", "Souhrn není dostupný.")

    def snapshot(previous: RecordSnapshot | None = None) -> RecordSnapshot:
        return approved_snapshot(
            session,
            context,
            izo=scope.izo,
            profile=scope.profile,
            start=scope.start,
            end=scope.end,
            module=request.module,
            authorize=authorize,
            previous=previous,
        )

    current = snapshot()
    raw = exchange(
        request.module,
        {
            "school": school,
            "plan": request.plan,
            "selection": f"{request.module}@{request.version}",
            "record_summary": {
                "records": current.records,
                "students": current.students,
                "placements": current.placements,
            },
        },
    )
    try:
        result = SummaryResult.model_validate_json(raw, strict=True)
    except ValueError as exc:
        raise AccessError("invalid_request", "Neplatný výsledek kontroly.") from exc
    # behem vypoctu nedrzime zamek databaze ani neprebirame puvodni opravneni
    session.expire_all()
    snapshot(current)
    return result
