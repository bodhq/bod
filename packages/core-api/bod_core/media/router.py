import asyncio
import hashlib
from datetime import timedelta
from typing import Annotated, Any
from urllib.parse import quote, unquote
from uuid import UUID

from fastapi import Header, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from starlette.responses import FileResponse

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.config import settings
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.exceptions import AppException, ErrorCode
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow

from .archives import archive_preview
from .formats import (
    AUDIO_TYPES,
    EXTENSIONS,
    INLINE_TYPES,
    MAX_FILE_BYTES,
    SOURCE_TYPES,
    SVG,
    TEXT_TYPES,
    VIDEO_TYPES,
    preview_mode,
    stored_type,
)
from .models import MediaFile, MediaLink
from .schemas import (
    AttachFile,
    MediaAttachmentRead,
    MediaFileRead,
    MediaLinkRead,
    MediaPreview,
)
from .service import (
    authorize_attachment,
    authorized_file,
    file_access_allowed,
    permitted,
    preview_office,
    service,
    upload_permission,
)
from .storage import MediaStorage, validate_file, validate_size

router = domain_router("/media", "media")
# soubezne dekodovani velkych obrazku a archivu je narocne na pamet
_validation_slots = asyncio.Semaphore(2)


async def _validated_upload(request: Request, kind: str, filename: str) -> bytes:
    data = bytearray()
    async for chunk in request.stream():
        if chunk:
            validate_size(len(data) + len(chunk))
            data.extend(chunk)
    payload = bytes(data)
    del data
    async with _validation_slots:
        await run_in_threadpool(validate_file, payload, kind, filename)
    return payload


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
                        "x-extensions": list(EXTENSIONS[kind]),
                        "x-preview": preview_mode(kind),
                        "x-source": kind in SOURCE_TYPES,
                    }
                }
                for kind in EXTENSIONS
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
    authorize(
        upload_permission(actor) in actor.permissions,
        "Chybí oprávnění k nahrávání příloh.",
    )
    content_type = (
        request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    )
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
    payload = await _validated_upload(request, content_type, filename)
    content_type = stored_type(payload, content_type)
    current = service(session)

    class UploadCommand(IdempotentCommand):
        filename: str
        sha256: str
        content_type: str

    command = UploadCommand(
        command_id=x_command_id,
        filename=filename,
        sha256=hashlib.sha256(payload).hexdigest(),
        content_type=content_type,
    )

    def store() -> object:
        def action(fresh: AccessContext) -> dict[str, Any]:
            def apply() -> dict[str, Any]:
                storage = MediaStorage(settings.media_root)
                key = storage.write(payload)
                entity = MediaFile(
                    uploaded_by=fresh.user.id,
                    storage_key=key,
                    filename=filename,
                    content_type=content_type,
                    size_bytes=len(payload),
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
                    after={"size_bytes": len(payload), "content_type": content_type},
                    operation="created",
                )
                return {"id": str(entity.id)}

            result = execute(current.repo, fresh, command, "media.upload", None, apply)
            file = authorized_file(current, fresh, UUID(result["id"]))
            authorize(file["uploaded_by"] == fresh.user.id, "Soubor patří jinému účtu.")
            return MediaFileRead.model_validate(file).model_dump(mode="json")

        return current.transaction(actor, upload_permission(actor), action)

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
            authorize_attachment(current, fresh, payload.file_id)
            authorize(
                permitted(current, fresh, payload.source_type, payload.source_id, True),
                "Nemáš právo připojit přílohu k záznamu.",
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
            return {"id": str(entity.id)}

        result = execute(current.repo, fresh, payload, "media.attach", None, apply)
        link = current.repo.one(
            "media_links",
            id=UUID(result["id"]),
            file_id=payload.file_id,
            source_type=payload.source_type,
            source_id=payload.source_id,
        )
        return MediaLinkRead.model_validate(link).model_dump(mode="json")

    return current.transaction(actor, upload_permission(actor), action)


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

    return current.transaction(
        actor,
        "media.upload" if "media.upload" in actor.permissions else "profile.self.read",
        read,
    )


@router.get("/files/{file_id}/preview", response_model=MediaPreview)
def preview_file(
    file_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def read(fresh: AccessContext) -> MediaPreview:
        file = authorized_file(current, fresh, file_id)
        kind = file["content_type"]
        mode = preview_mode(kind)
        if mode == "archive":
            entries, truncated = archive_preview(
                MediaStorage(settings.media_root).read(file["storage_key"])
            )
            return MediaPreview(
                id=file_id,
                filename=file["filename"],
                content_type=kind,
                kind=mode,
                entries=entries,
                truncated=truncated,
            )
        if mode != "text":
            return MediaPreview(
                id=file_id,
                filename=file["filename"],
                content_type=kind,
                kind=mode,
                inline_url=f"/api/v1/media/files/{file_id}/inline"
                if mode == "inline"
                else None,
            )
        data = MediaStorage(settings.media_root).read(file["storage_key"])
        contents = (
            data.decode("utf-8-sig")
            if kind in TEXT_TYPES
            else preview_office(data, kind)
        )
        return MediaPreview(
            id=file_id,
            filename=file["filename"],
            content_type=kind,
            kind="text",
            text=contents[:8000],
            truncated=len(contents) > 8000,
        )

    return current.transaction(
        actor,
        "media.upload" if "media.upload" in actor.permissions else "profile.self.read",
        read,
    )


@router.get("/files/{file_id}/inline", response_class=Response)
def inline_file(
    file_id: UUID, request: Request, actor: CurrentContextDep, session: SessionDep
) -> Response:
    current = service(session)

    def read(fresh: AccessContext) -> Response:
        file = authorized_file(current, fresh, file_id)
        require(
            file["content_type"] in INLINE_TYPES,
            "Tento typ nelze zobrazit inline.",
        )
        storage = MediaStorage(settings.media_root)
        headers = {
            "Content-Disposition": "inline",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox",
            "Cache-Control": "no-store",
        }
        kind = file["content_type"]
        if kind == SVG:
            # SVG povolime jen jako obrazek, ne jako samostatnou stranku
            require(
                request.headers.get("sec-fetch-dest") == "image",
                "Náhled SVG je dostupný jen jako obrázek.",
            )
            headers["Content-Security-Policy"] = (
                "sandbox; default-src 'none'; style-src 'unsafe-inline'; "
                "base-uri 'none'; frame-ancestors 'none'"
            )
            headers["Cross-Origin-Resource-Policy"] = "same-origin"
            headers["Vary"] = "Sec-Fetch-Dest"
        if kind in AUDIO_TYPES or kind in VIDEO_TYPES:
            # pri pretaceni overime opravneni i pro kazdy pozadavek s Range
            path = storage.path(file["storage_key"])
            if not path.is_file():
                raise AppException(
                    503, ErrorCode.MEDIA_UNAVAILABLE, "Soubor není dostupný v úložišti."
                )
            return FileResponse(path, media_type=kind, headers=headers)
        return Response(
            content=storage.read(file["storage_key"]), media_type=kind, headers=headers
        )

    return current.transaction(
        actor,
        "media.upload" if "media.upload" in actor.permissions else "profile.self.read",
        read,
    )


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

    current.transaction(actor, upload_permission(actor), action)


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
        )
        # dalsi vazba muze zakazat i zobrazeni nazvu souboru v seznamu
        visible: list[dict[str, Any]] = []
        skip = offset
        with session.execute(query.execution_options(yield_per=100)) as result:
            for batch in result.mappings().partitions(100):
                by_file: dict[UUID, list[dict[str, Any]]] = {
                    row["file_id"]: [] for row in batch
                }
                related = select(links).where(links.c.file_id.in_(list(by_file)))
                for link in session.execute(related).mappings():
                    by_file[link["file_id"]].append(dict(link))
                for row in batch:
                    if not file_access_allowed(current, fresh, by_file[row["file_id"]]):
                        continue
                    if skip:
                        skip -= 1
                        continue
                    visible.append(dict(row))
                    if len(visible) == limit:
                        return visible
        return visible

    return current.transaction(
        actor,
        "media.upload" if "media.upload" in actor.permissions else "profile.self.read",
        read,
    )
