"""omezena kontrola ZIP a kancelarskych balicku bez zapisu na disk."""

import stat
import struct
import unicodedata
import zlib
from dataclasses import dataclass
from io import BytesIO
from pathlib import PurePosixPath
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile, ZipInfo

from bod_core.exceptions import AppException, ErrorCode

from .formats import EXTENSIONS, MAX_FILE_BYTES, OFFICE_TYPES, OPEN_DOCUMENT
from .schemas import ArchiveEntry

MAX_ENTRIES = 2000
MAX_EXPANDED = 64 * 1024 * 1024
MAX_RATIO = 150
DOCUMENT_EXTENSIONS = {
    EXTENSIONS[kind][0]: kind for kind in (*OFFICE_TYPES, *OPEN_DOCUMENT)
}
BLOCKED_SUFFIXES = {
    "exe",
    "com",
    "bat",
    "cmd",
    "msi",
    "scr",
    "dll",
    "lnk",
    "vbs",
    "ps1",
    "jar",
    "hta",
    "reg",
    "pif",
    "url",
    "iso",
    "zip",
    "rar",
    "7z",
    "gz",
    "bz2",
    "xz",
    "tar",
    "tgz",
    "cab",
    "docm",
    "xlsm",
    "pptm",
}
ARCHIVE_PREFIXES = (
    b"PK\x03\x04",
    b"PK\x05\x06",
    b"Rar!",
    b"7z\xbc\xaf\x27\x1c",
    b"\x1f\x8b",
    b"BZh",
    b"\xfd7zXZ\x00",
)


@dataclass
class ArchiveBudget:
    entries: int = MAX_ENTRIES
    remaining: int = MAX_EXPANDED


def _check_path(item: ZipInfo) -> str:
    name = unicodedata.normalize("NFC", item.orig_filename).casefold()
    parts = name.removesuffix("/").split("/")
    mode = stat.S_IFMT(item.external_attr >> 16)
    if (
        len(parts) > 32
        or len(name) > 1024
        or "\\" in name
        or ":" in name
        or any(unicodedata.category(char) in {"Cc", "Cf"} for char in name)
        or any(not part or part.endswith((".", " ")) for part in parts)
        or mode not in {0, stat.S_IFDIR if item.is_dir() else stat.S_IFREG}
        or item.flag_bits & 1
        or item.compress_type not in {ZIP_STORED, ZIP_DEFLATED}
    ):
        raise BadZipFile
    return name


def _contents(stream: BytesIO, archive: ZipFile, item: ZipInfo) -> bytes:
    # open overi lokalni hlavicku, jmeno i prekryv dat sousednich polozek
    with archive.open(item):
        compressed = stream.getbuffer()[
            stream.tell() : stream.tell() + item.compress_size
        ]
        if item.compress_type == ZIP_STORED:
            if len(compressed) != item.file_size:
                raise BadZipFile
            data = bytes(compressed)
        else:
            # ZipExtFile zkracuje vystup na uvedenou delku, proto overime i konec
            decoder = zlib.decompressobj(-zlib.MAX_WBITS)
            data = decoder.decompress(compressed, item.file_size + 1)
            if not decoder.eof or decoder.unused_data or len(data) != item.file_size:
                raise BadZipFile
        if zlib.crc32(data) != item.CRC:
            raise BadZipFile
        return data


def _inspect(data: bytes, kind: str, budget: ArchiveBudget, depth: int) -> None:
    # pocet zaznamu omezime jeste pred alokaci objektu ZipInfo
    if (
        depth > 1
        or not data.startswith(b"PK\x03\x04")
        or data.count(b"PK\x01\x02") > budget.entries
    ):
        raise BadZipFile
    stream = BytesIO(data)
    with ZipFile(stream) as archive:
        entries = archive.infolist()
        budget.entries -= len(entries)
        expanded = sum(item.file_size for item in entries)
        budget.remaining -= expanded
        if (
            not entries
            or budget.entries < 0
            or budget.remaining < 0
            or expanded > MAX_RATIO * len(data)
        ):
            raise BadZipFile
        names: set[str] = set()
        for item in entries:
            name = _check_path(item)
            if (
                name in names
                or item.file_size > MAX_FILE_BYTES
                or item.file_size > max(1024 * 1024, MAX_RATIO * item.compress_size)
                or (item.is_dir() and item.file_size > 0)
            ):
                raise BadZipFile
            names.add(name)
            suffix = PurePosixPath(name).suffix.lstrip(".")
            if suffix in BLOCKED_SUFFIXES or name.endswith("vbaproject.bin"):
                raise BadZipFile
            content = _contents(stream, archive, item)
            if content.startswith(b"PK\x03\x04") and suffix in DOCUMENT_EXTENSIONS:
                _inspect(content, DOCUMENT_EXTENSIONS[suffix], budget, depth + 1)
            elif (
                content.startswith(ARCHIVE_PREFIXES)
                or content.startswith((b"MZ", b"\x7fELF"))
                or content[257:262] == b"ustar"
            ):
                raise BadZipFile
            if (
                name == "mimetype"
                and kind in OPEN_DOCUMENT
                and content != kind.encode()
            ):
                raise BadZipFile
        if kind in OFFICE_TYPES and not {
            "[Content_Types].xml",
            OFFICE_TYPES[kind],
        } <= set(archive.namelist()):
            raise BadZipFile
        if kind in OPEN_DOCUMENT and not {"mimetype", "content.xml"} <= names:
            raise BadZipFile


def validate_archive(data: bytes, kind: str) -> None:
    try:
        _inspect(data, kind, ArchiveBudget(), 0)
    except (
        BadZipFile,
        ValueError,
        RuntimeError,
        EOFError,
        OSError,
        struct.error,
        zlib.error,
        OverflowError,
    ) as error:
        raise AppException(
            415,
            ErrorCode.MEDIA_UNSAFE_ARCHIVE,
            "Archiv je neplatný, obsahuje nepovolené položky nebo překračuje limity.",
        ) from error


def archive_preview(data: bytes) -> tuple[list[ArchiveEntry], bool]:
    # nahled cte pouze centralni adresar, nerozbaluje obsah
    try:
        with ZipFile(BytesIO(data)) as archive:
            files = [item for item in archive.infolist() if not item.is_dir()]
            return [
                ArchiveEntry(name=item.filename, size_bytes=item.file_size)
                for item in files[:100]
            ], len(files) > 100
    except (BadZipFile, ValueError, OSError) as error:
        raise AppException(
            422, ErrorCode.MEDIA_UNSAFE_ARCHIVE, "Obsah archivu nelze zobrazit."
        ) from error
