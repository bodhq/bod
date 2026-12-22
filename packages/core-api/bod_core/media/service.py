from io import BytesIO
from typing import Any
from uuid import UUID
from zipfile import BadZipFile, ZipFile

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from sqlmodel import Session

from bod_core.access.service import AccessContext
from bod_core.domain.resource import Resource
from bod_core.domain.schemas import DomainInput
from bod_core.domain.service import DomainService, authorize, instant
from bod_core.exceptions import AppException, ErrorCode
from bod_core.modules import hook_results
from bod_core.users.models import utcnow

from .formats import OPEN_DOCUMENT
from .models import MediaFile
from .schemas import MediaFileRead


def upload_permission(actor: AccessContext) -> str:
    return (
        "media.upload" if "media.upload" in actor.permissions else "profile.self.update"
    )


def service(session: Session) -> DomainService:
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


def file_access_allowed(
    current: DomainService, actor: AccessContext, links: list[dict[str, Any]]
) -> bool:
    return not any(
        result is False
        for result in hook_results("media.file_access", current.repo, actor, links)
    )


def linked_file_readable(
    current: DomainService, actor: AccessContext, links: list[dict[str, Any]]
) -> bool:
    return file_access_allowed(current, actor, links) and any(
        permitted(current, actor, link["source_type"], link["source_id"], False)
        for link in links
    )


def authorized_file(
    current: DomainService, actor: AccessContext, file_id: UUID
) -> dict[str, Any]:
    file = current.repo.one("media_files", id=file_id)
    links = current.repo.rows("media_links", file_id=file_id)
    authorize(
        linked_file_readable(current, actor, links)
        if links
        else file["uploaded_by"] == actor.user.id
        and instant(file["expires_at"]) > utcnow(),
        "K příloze nemáš přístup.",
    )
    return file


def authorize_attachment(
    current: DomainService, actor: AccessContext, file_id: UUID
) -> None:
    file = authorized_file(current, actor, file_id)
    authorize(file["uploaded_by"] == actor.user.id, "Soubor patří jinému uživateli.")


def preview_office(data: bytes, content_type: str) -> str:
    try:
        with ZipFile(BytesIO(data)) as archive:
            if content_type in OPEN_DOCUMENT:
                names = ["content.xml"]
            elif content_type.endswith("wordprocessingml.document"):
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
