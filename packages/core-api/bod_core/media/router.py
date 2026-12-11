import hashlib
from datetime import datetime, timedelta
from io import BytesIO
from typing import Annotated, Any
from urllib.parse import quote, unquote
from uuid import UUID
from zipfile import BadZipFile, ZipFile

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.config import settings
from bod_core.domain.resource import Resource
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import DomainService, authorize, instant, require
from bod_core.exceptions import AppException, ErrorCode
from bod_core.modules import hook_results
from bod_core.operations.service import IdempotentCommand, execute
from bod_core.users.models import utcnow
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import Field

from .models import MediaFile, MediaLink
from .storage import (
    ALLOWED_TYPES,
    MAX_FILE_BYTES,
    OFFICE_TYPES,
    MediaStorage,
    validate_file,
)

router = APIRouter(
    prefix="/media",
    tags=["media"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class MediaFileRead(DomainRead):
    id: UUID
    uploaded_by: UUID
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    created_at: datetime
    expires_at: datetime


class AttachFile(IdempotentCommand):
    file_id: UUID
    source_type: str = Field(min_length=1, max_length=100)
    source_id: UUID


class MediaLinkRead(DomainRead):
    id: UUID
    file_id: UUID
    source_type: str
    source_id: UUID
    created_at: datetime


def service(session: SessionDep) -> DomainService:
    return DomainService(
        session,
        Resource(
            "media_files",
            MediaFile,
            DomainInput,
            DomainInput,
            MediaFileRead,
            "profile.self.read",
            lock_namespace="media",
        ),
    )


def permitted(
    current: DomainService,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool:
    checks = hook_results(
        "media.authorize", current.repo, actor, source_type, source_id, write
    )
    return any(c is True for c in checks) and not any(c is False for c in checks)


@router.post(
    "/uploads",
    response_model=MediaFileRead,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                kind: {
                    "schema": {
                        "type": "string",
                        "format": "binary",
                        "x-maxSizeBytes": MAX_FILE_BYTES,
                    }
                }
                for kind in ALLOWED_TYPES
            },
        }
    },
)
async def upload(
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
    x_command_id: Annotated[UUID, Header()],
    x_filename: Annotated[
        str,
        Header(
            min_length=1,
            max_length=4096,
            description="Název souboru kódovaný percent UTF-8.",
        ),
    ],
) -> object:
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_FILE_BYTES:
            validate_file(bytes(MAX_FILE_BYTES + 1), "invalid")
        data.extend(chunk)
    content_type = (
        request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    )
    validate_file(bytes(data), content_type)
    try:
        decoded_filename = unquote(x_filename, encoding="utf-8", errors="strict")
    except UnicodeDecodeError as error:
        raise AppException(
            422, ErrorCode.VALIDATION_ERROR, "Název souboru není platné UTF-8."
        ) from error
    filename = decoded_filename.replace("\\", "/").split("/")[-1]
    require(
        0 < len(filename) <= 255
        and filename not in {".", ".."}
        and all(ord(c) >= 32 and ord(c) != 127 for c in filename),
        "Neplatný název souboru.",
    )
    current = service(session)

    class UploadCommand(IdempotentCommand):
        filename: str
        sha256: str
        content_type: str

    command = UploadCommand(
        command_id=x_command_id,
        filename=filename,
        sha256=hashlib.sha256(data).hexdigest(),
        content_type=content_type,
    )

    def store() -> object:
        def action(fresh: AccessContext) -> dict[str, Any]:
            def apply() -> dict[str, Any]:
                storage = MediaStorage(settings.media_root)
                key = storage.write(bytes(data))
                entity = MediaFile(
                    uploaded_by=fresh.user.id,
                    storage_key=key,
                    filename=filename,
                    content_type=content_type,
                    size_bytes=len(data),
                    sha256=command.sha256,
                    expires_at=utcnow() + timedelta(days=1),
                )
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "media.uploaded",
                    "media_files",
                    str(entity.id),
                    after={"size_bytes": len(data), "content_type": content_type},
                    operation="created",
                )
                return MediaFileRead.model_validate(entity).model_dump(mode="json")

            return execute(current.repo, fresh, command, "media.upload", None, apply)

        return current.transaction(actor, "profile.self.update", action)

    return await run_in_threadpool(store)


@router.post("/links", response_model=MediaLinkRead, status_code=201)
def attach(
    payload: AttachFile, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            permitted(current, fresh, payload.source_type, payload.source_id, True),
            "Nemáš právo připojit přílohu k záznamu.",
        )

        def apply() -> dict[str, Any]:
            file = current.repo.one("media_files", id=payload.file_id)
            authorize(
                permitted(current, fresh, payload.source_type, payload.source_id, True),
                "Nemáš právo připojit přílohu k záznamu.",
            )
            authorize(
                file["uploaded_by"] == fresh.user.id,
                "Dočasný soubor patří jinému uživateli.",
            )
            authorize(
                instant(file["expires_at"]) > utcnow()
                or bool(current.repo.rows("media_links", file_id=payload.file_id)),
                "Platnost dočasného souboru vypršela.",
            )
            old = current.repo.rows(
                "media_links",
                file_id=payload.file_id,
                source_type=payload.source_type,
                source_id=payload.source_id,
            )
            entity = (
                current.repo.entity(MediaLink, {"id": old[0]["id"]})
                if old
                else MediaLink(
                    file_id=payload.file_id,
                    source_type=payload.source_type,
                    source_id=payload.source_id,
                    created_by=fresh.user.id,
                )
            )
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "media.attached",
                "media_links",
                str(entity.id),
                after=MediaLinkRead.model_validate(entity).model_dump(mode="json"),
                operation="created",
            )
            return MediaLinkRead.model_validate(entity).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "media.attach", None, apply)

    return current.transaction(actor, "profile.self.update", action)


def authorized_file(
    current: DomainService, actor: AccessContext, file_id: UUID
) -> dict[str, Any]:
    file = current.repo.one("media_files", id=file_id)
    links = current.repo.rows("media_links", file_id=file_id)
    authorize(
        any(
            permitted(current, actor, link["source_type"], link["source_id"], False)
            for link in links
        )
        if links
        else file["uploaded_by"] == actor.user.id
        and instant(file["expires_at"]) > utcnow(),
        "K příloze nemáš přístup.",
    )
    return file


@router.get(
    "/files/{file_id}",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/octet-stream": {
                    "schema": {"type": "string", "format": "binary"}
                }
            }
        }
    },
)
def download(file_id: UUID, actor: CurrentContextDep, session: SessionDep) -> Response:
    current = service(session)

    def read(fresh: AccessContext) -> Response:
        file = authorized_file(current, fresh, file_id)
        data = MediaStorage(settings.media_root).read(file["storage_key"])
        return Response(
            content=data,
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": "attachment; filename*=UTF-8''"
                + quote(file["filename"], safe=""),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-store",
            },
        )

    return current.transaction(actor, "profile.self.read", read)


class MediaPreview(DomainRead):
    id: UUID
    filename: str
    content_type: str
    kind: str
    text: str | None = None
    truncated: bool = False
    inline_url: str | None = None


def preview_office(data: bytes, content_type: str) -> str:
    try:
        with ZipFile(BytesIO(data)) as archive:
            if content_type.endswith("wordprocessingml.document"):
                names = ["word/document.xml"]
            elif content_type.endswith("spreadsheetml.sheet"):
                strings: list[str] = []
                try:
                    member = archive.getinfo("xl/sharedStrings.xml")
                    if member.file_size <= 2 * 1024 * 1024:
                        root = ElementTree.fromstring(
                            archive.read(member), forbid_dtd=True
                        )
                        strings = [
                            "".join(item.itertext())
                            for item in root
                            if item.tag.endswith("}si")
                        ]
                except KeyError:
                    pass
                try:
                    sheet = archive.getinfo("xl/worksheets/sheet1.xml")
                except KeyError:
                    return ""
                if sheet.file_size > 2 * 1024 * 1024:
                    return ""
                root = ElementTree.fromstring(archive.read(sheet), forbid_dtd=True)
                rows = []
                for row in root.iter():
                    if not row.tag.endswith("}row"):
                        continue
                    cells = []
                    for cell in row:
                        if not cell.tag.endswith("}c"):
                            continue
                        value = "".join(cell.itertext()).strip()
                        if cell.get("t") == "s" and value.isdigit():
                            index = int(value)
                            value = strings[index] if index < len(strings) else ""
                        cells.append(value)
                    rows.append("\t".join(cells))
                    if len(rows) >= 100:
                        break
                return "\n".join(rows)
            else:
                names = ["ppt/slides/slide1.xml"]
            parts: list[str] = []
            for name in names:
                try:
                    member = archive.getinfo(name)
                except KeyError:
                    continue
                if member.file_size > 2 * 1024 * 1024:
                    continue
                root = ElementTree.fromstring(archive.read(member), forbid_dtd=True)
                parts.extend(
                    value.strip() for value in root.itertext() if value.strip()
                )
            return " ".join(parts)
    except (
        BadZipFile,
        ElementTree.ParseError,
        DefusedXmlException,
        ValueError,
        RuntimeError,
    ) as error:
        raise AppException(
            422, ErrorCode.VALIDATION_ERROR, "Soubor nelze zobrazit."
        ) from error


@router.get("/files/{file_id}/preview", response_model=MediaPreview)
def preview_file(
    file_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def read(fresh: AccessContext) -> MediaPreview:
        file = authorized_file(current, fresh, file_id)
        kind = file["content_type"]
        if kind in {"application/pdf", "image/png", "image/jpeg"}:
            return MediaPreview(
                id=file_id,
                filename=file["filename"],
                content_type=kind,
                kind="inline",
                inline_url=f"/api/v1/media/files/{file_id}/inline",
            )
        data = MediaStorage(settings.media_root).read(file["storage_key"])
        if kind in {"text/plain", "text/csv"}:
            contents = data.decode("utf-8")
        elif kind in OFFICE_TYPES:
            contents = preview_office(data, kind)
        else:
            return MediaPreview(
                id=file_id,
                filename=file["filename"],
                content_type=kind,
                kind="download",
            )
        return MediaPreview(
            id=file_id,
            filename=file["filename"],
            content_type=kind,
            kind="text",
            text=contents[:8000],
            truncated=len(contents) > 8000,
        )

    return current.transaction(actor, "profile.self.read", read)


@router.get("/files/{file_id}/inline", response_class=Response)
def inline_file(
    file_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> Response:
    current = service(session)

    def read(fresh: AccessContext) -> Response:
        file = authorized_file(current, fresh, file_id)
        require(
            file["content_type"] in {"application/pdf", "image/png", "image/jpeg"},
            "Tento typ nelze zobrazit inline.",
        )
        return Response(
            content=MediaStorage(settings.media_root).read(file["storage_key"]),
            media_type=file["content_type"],
            headers={
                "Content-Disposition": "inline",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "sandbox",
                "Cache-Control": "no-store",
            },
        )

    return current.transaction(actor, "profile.self.read", read)


@router.delete("/links/{link_id}", status_code=204)
def detach(link_id: UUID, actor: CurrentContextDep, session: SessionDep) -> None:
    current = service(session)

    def action(fresh: AccessContext) -> None:
        link = current.repo.entity(MediaLink, {"id": link_id})
        authorize(
            permitted(current, fresh, link.source_type, link.source_id, True),
            "Nemáš právo odebrat přílohu.",
        )
        current.access.repo.audit(
            fresh,
            "media.detached",
            "media_links",
            str(link_id),
            before=MediaLinkRead.model_validate(link).model_dump(mode="json"),
            operation="deleted",
        )
        current.repo.remove(link)

    current.transaction(actor, "profile.self.update", action)


class MediaAttachmentRead(MediaLinkRead):
    filename: str
    content_type: str
    size_bytes: int


@router.get("/links", response_model=list[MediaAttachmentRead])
def attachments(
    source_type: str,
    source_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import select

    current = service(session)

    def read(fresh: AccessContext) -> object:
        authorize(
            permitted(current, fresh, source_type, source_id, False),
            "K přílohám záznamu nemáš přístup.",
        )
        links, files = (
            current.repo.table("media_links"),
            current.repo.table("media_files"),
        )
        query = (
            select(links, files.c.filename, files.c.content_type, files.c.size_bytes)
            .join(files, files.c.id == links.c.file_id)
            .where(links.c.source_type == source_type, links.c.source_id == source_id)
            .order_by(links.c.created_at, links.c.id)
            .offset(offset)
            .limit(limit)
        )
        return [dict(row) for row in session.execute(query).mappings()]

    return current.transaction(actor, "profile.self.read", read)
