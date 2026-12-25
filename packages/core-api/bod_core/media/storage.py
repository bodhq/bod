import os
import re
from pathlib import Path
from uuid import uuid4

from bod_core.config import settings
from bod_core.exceptions import AppException, ErrorCode

from .antivirus import scan
from .archives import validate_archive
from .formats import (
    EXTENSIONS,
    IMAGE_TYPES,
    MAX_FILE_BYTES,
    OFFICE_TYPES,
    OPEN_DOCUMENT,
    SOURCE_TYPES,
    SVG,
    TEXT_TYPES,
    valid_image,
    valid_recording,
    valid_svg,
    valid_text,
)


def validate_size(size: int) -> None:
    if not 0 < size <= MAX_FILE_BYTES:
        raise AppException(
            413, ErrorCode.MEDIA_FILE_TOO_LARGE, "Soubor musí mít 1 bajt až 25 MiB."
        )


def validate_file(data: bytes, content_type: str, filename: str | None = None) -> None:
    validate_size(len(data))
    extensions = EXTENSIONS.get(content_type)
    if not extensions or (
        filename is not None and Path(filename).suffix[1:].lower() not in extensions
    ):
        raise unsupported()

    archive = (
        content_type == "application/zip"
        or content_type in OFFICE_TYPES
        or content_type in OPEN_DOCUMENT
    )
    if archive:
        validate_archive(data, content_type)
    elif content_type == SVG:
        if not valid_svg(data):
            raise unsupported()
    elif content_type == "application/pdf":
        if not data.startswith(b"%PDF-"):
            raise unsupported()
    elif content_type in TEXT_TYPES:
        if not valid_text(data, content_type):
            raise unsupported()
    elif content_type not in IMAGE_TYPES and not valid_recording(data, content_type):
        raise unsupported()

    # archivy, zdrojove soubory a SVG kontrolujeme i v samostatnem vyvojovem API
    if (
        settings.clamav_host
        or archive
        or content_type in SOURCE_TYPES
        or content_type == SVG
    ):
        scan(data)
    if content_type in IMAGE_TYPES and not valid_image(data, content_type):
        raise unsupported()


def unsupported() -> AppException:
    return AppException(
        415,
        ErrorCode.MEDIA_UNSUPPORTED_TYPE,
        "Soubor musí odpovídat podporovanému formátu, příponě a uvedenému typu obsahu.",
    )


class MediaStorage:
    def __init__(self, root: Path) -> None:
        self.directory = root.resolve() / "attachments"

    def path(self, key: str) -> Path:
        if re.fullmatch(r"[0-9a-f]{32}\.bin", key) is None:
            raise AppException(
                503, ErrorCode.MEDIA_UNAVAILABLE, "Úložiště příloh není dostupné."
            )
        return self.directory / key

    def write(self, data: bytes) -> str:
        key = uuid4().hex + ".bin"
        try:
            self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            with self.path(key).open("xb") as stream:
                os.chmod(stream.name, 0o600)
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
        except OSError as error:
            raise AppException(
                503, ErrorCode.MEDIA_UNAVAILABLE, "Úložiště příloh není dostupné."
            ) from error
        return key

    def read(self, key: str) -> bytes:
        try:
            return self.path(key).read_bytes()
        except OSError as error:
            raise AppException(
                503, ErrorCode.MEDIA_UNAVAILABLE, "Soubor není dostupný v úložišti."
            ) from error

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)
