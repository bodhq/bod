import os
import re
from pathlib import Path
from uuid import uuid4

from bod_core.exceptions import AppException, ErrorCode

MAX_FILE_BYTES = 15 * 1024 * 1024
SIGNATURES = {
    "application/pdf": b"%PDF-",
    "image/png": b"\x89PNG\r\n\x1a\n",
    "image/jpeg": b"\xff\xd8\xff",
}


def validate_file(data: bytes, content_type: str) -> None:
    if not data or len(data) > MAX_FILE_BYTES:
        raise AppException(
            413, ErrorCode.MEDIA_FILE_TOO_LARGE, "Soubor musí mít 1 bajt až 15 MiB."
        )
    if content_type in SIGNATURES and data.startswith(SIGNATURES[content_type]):
        return
    if content_type == "text/plain":
        try:
            text = data.decode("utf-8")
            if "\x00" not in text:
                return
        except UnicodeDecodeError:
            pass
    raise AppException(
        415,
        ErrorCode.MEDIA_UNSUPPORTED_TYPE,
        "Povolen je PDF, PNG, JPEG nebo text UTF-8 odpovídající Content-Type.",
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
