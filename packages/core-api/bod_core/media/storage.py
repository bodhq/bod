import os
import re
from io import BytesIO
from pathlib import Path
from uuid import uuid4
from zipfile import BadZipFile, ZipFile

from bod_core.exceptions import AppException, ErrorCode

MAX_FILE_BYTES = 25 * 1024 * 1024
SIGNATURES = {
    "application/pdf": b"%PDF-",
    "image/png": b"\x89PNG\r\n\x1a\n",
    "image/jpeg": b"\xff\xd8\xff",
}
OFFICE_TYPES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (
        "word/document.xml"
    ),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": (
        "xl/workbook.xml"
    ),
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": (
        "ppt/presentation.xml"
    ),
}
ALLOWED_TYPES = (*SIGNATURES, "text/plain", "text/csv", *OFFICE_TYPES)


def validate_file(data: bytes, content_type: str) -> None:
    if not data or len(data) > MAX_FILE_BYTES:
        raise AppException(
            413, ErrorCode.MEDIA_FILE_TOO_LARGE, "Soubor musí mít 1 bajt až 25 MiB."
        )
    if content_type in SIGNATURES and data.startswith(SIGNATURES[content_type]):
        return
    if content_type in {"text/plain", "text/csv"}:
        try:
            text = data.decode("utf-8")
            if "\x00" not in text:
                return
        except UnicodeDecodeError:
            pass
    if content_type in OFFICE_TYPES:
        try:
            with ZipFile(BytesIO(data)) as archive:
                files = archive.infolist()
                names = {item.filename for item in files}
                if (
                    len(files) <= 2000
                    and sum(item.file_size for item in files) <= 100 * 1024 * 1024
                    and "[Content_Types].xml" in names
                    and OFFICE_TYPES[content_type] in names
                    and all(not item.flag_bits & 1 for item in files)
                ):
                    return
        except (BadZipFile, ValueError):
            pass
    raise AppException(
        415,
        ErrorCode.MEDIA_UNSUPPORTED_TYPE,
        "Soubor musí odpovídat podporovanému formátu a uvedenému typu obsahu.",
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
