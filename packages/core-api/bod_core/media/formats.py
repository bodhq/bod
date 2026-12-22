"""formaty priloh pro validaci obsahu, nahledy a klienta generovaneho z OpenAPI."""

import json
from collections.abc import Iterator
from io import BytesIO

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from PIL import Image

MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_IMAGE_PIXELS = 32_000_000

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
OFFICE_TYPES = {
    DOCX: "word/document.xml",
    XLSX: "xl/workbook.xml",
    PPTX: "ppt/presentation.xml",
}
OPEN_DOCUMENT = {
    "application/vnd.oasis.opendocument.text": "odt",
    "application/vnd.oasis.opendocument.spreadsheet": "ods",
    "application/vnd.oasis.opendocument.presentation": "odp",
}
# zdrojove soubory cteme jako UTF-8 bez interpretace jejich obsahu
SOURCE_TYPES = {
    "text/x-python": ("py", "pyi", "pyw", "pyx", "pxd"),
    "text/html": ("html", "htm"),
    "application/xhtml+xml": ("xhtml",),
    "text/css": ("css",),
    "text/x-scss": ("scss", "sass", "less", "styl"),
    "text/javascript": ("js", "mjs", "cjs", "jsx"),
    "text/typescript": ("ts", "mts", "cts", "tsx"),
    "text/x-vue": ("vue",),
    "text/x-svelte": ("svelte",),
    "text/x-astro": ("astro",),
    "text/x-template": ("ejs", "hbs", "twig", "pug", "jinja", "jinja2", "j2"),
    "text/x-php": ("php", "phtml"),
    "text/x-c": ("c", "h"),
    "text/x-c++": ("cpp", "cc", "cxx", "hpp", "hh", "hxx", "ipp", "inl"),
    "text/x-csharp": ("cs", "csx"),
    "text/x-fsharp": ("fs", "fsi", "fsx"),
    "text/x-vb": ("vb",),
    "text/x-java-source": ("java",),
    "text/x-kotlin": ("kt", "kts"),
    "text/x-scala": ("scala", "sc"),
    "text/x-groovy": ("groovy", "gradle"),
    "text/x-go": ("go",),
    "text/x-rust": ("rs",),
    "text/x-swift": ("swift",),
    "text/x-dart": ("dart",),
    "text/x-ruby": ("rb", "erb", "rake"),
    "text/x-lua": ("lua", "luau"),
    "text/x-perl": ("pl", "pm"),
    "text/x-shellscript": ("sh", "bash", "zsh", "fish"),
    "text/x-pascal": ("pas", "pp", "dpr", "lpr"),
    "text/x-asm": ("asm", "s", "inc"),
    "text/x-arduino": ("ino", "pde"),
    "text/x-haskell": ("hs", "lhs"),
    "text/x-elixir": ("ex", "exs"),
    "text/x-erlang": ("erl", "hrl"),
    "text/x-clojure": ("clj", "cljs", "cljc"),
    "text/x-lisp": ("lisp", "lsp", "scm", "rkt"),
    "text/x-fortran": ("f", "f90", "f95"),
    "text/x-r": ("r", "rmd"),
    "text/x-julia": ("jl",),
    "text/x-matlab": ("m",),
    "text/x-zig": ("zig",),
    "text/x-gdscript": ("gd",),
    "text/x-shader": ("glsl", "vert", "frag", "wgsl", "hlsl"),
    "application/sql": ("sql",),
    "application/graphql": ("graphql", "gql"),
    "application/xml": ("xml", "xsd", "xsl", "xslt", "csproj", "fsproj", "props"),
    "application/yaml": ("yaml", "yml"),
    "application/toml": ("toml",),
    "text/x-ini": ("ini", "cfg", "conf", "properties"),
    "text/x-jsonc": ("jsonc", "json5"),
    "application/x-ndjson": ("ndjson", "jsonl"),
    "application/x-ipynb+json": ("ipynb",),
    "text/x-protobuf": ("proto",),
    "text/x-dockerfile": ("dockerfile",),
    "text/x-makefile": ("mk", "makefile"),
    "text/x-cmake": ("cmake",),
    "text/x-diff": ("patch", "diff"),
    "text/x-tex": ("tex", "sty", "cls", "bib"),
    "text/x-mdx": ("mdx",),
}
TEXT_TYPES = {
    **SOURCE_TYPES,
    "text/plain": ("txt", "log"),
    "text/csv": ("csv",),
    "text/tab-separated-values": ("tsv",),
    "text/markdown": ("md", "markdown"),
    "application/json": ("json",),
}
SVG = "image/svg+xml"
IMAGE_TYPES = {
    "image/png": ("png",),
    "image/jpeg": ("jpeg", "jpg", "jfif"),
    "image/webp": ("webp",),
    "image/avif": ("avif",),
    "image/bmp": ("bmp",),
    "image/tiff": ("tiff", "tif"),
}
AUDIO_TYPES = {
    "audio/mpeg": ("mp3",),
    "audio/wav": ("wav", "wave"),
    "audio/flac": ("flac",),
    "audio/ogg": ("ogg", "oga", "opus"),
    "audio/mp4": ("m4a",),
    "audio/aac": ("aac",),
}
VIDEO_TYPES = {
    "video/mp4": ("mp4", "m4v"),
    "video/webm": ("webm",),
    "video/quicktime": ("mov",),
}
MOVIE_TYPES = {"video/mp4", "video/quicktime"}
EXTENSIONS = {
    "application/pdf": ("pdf",),
    SVG: ("svg",),
    **IMAGE_TYPES,
    **AUDIO_TYPES,
    **VIDEO_TYPES,
    **TEXT_TYPES,
    DOCX: ("docx",),
    XLSX: ("xlsx",),
    PPTX: ("pptx",),
    **{kind: (suffix,) for kind, suffix in OPEN_DOCUMENT.items()},
    "application/zip": ("zip",),
}
INLINE_TYPES = {"application/pdf", SVG, *IMAGE_TYPES, *AUDIO_TYPES, *VIDEO_TYPES} - {
    "image/tiff"
}


def preview_mode(kind: str) -> str:
    if kind == "application/zip":
        return "archive"
    if kind in INLINE_TYPES:
        return "inline"
    if kind in TEXT_TYPES or kind in OFFICE_TYPES or kind in OPEN_DOCUMENT:
        return "text"
    return "download"


def valid_image(data: bytes, kind: str) -> bool:
    try:
        # omezime i soucet snimku animace, velikost souboru sama nestaci
        with Image.open(BytesIO(data), formats=[kind.split("/")[1].upper()]) as image:
            pixels = image.width * image.height
            if pixels > MAX_IMAGE_PIXELS:
                return False
            image.verify()
        with Image.open(BytesIO(data), formats=[kind.split("/")[1].upper()]) as image:
            total = 0
            for index in range(501):
                if index:
                    try:
                        image.seek(index)
                    except EOFError:
                        return True
                pixels = image.width * image.height
                total += pixels
                if index == 500 or pixels > MAX_IMAGE_PIXELS or total > 100_000_000:
                    return False
                image.load()
        return False
    except (OSError, ValueError, SyntaxError, KeyError, Image.DecompressionBombError):
        return False


def valid_svg(data: bytes) -> bool:
    # povolime statickou grafiku, bez skriptu, pripojenych dokumentu a externich odkazu
    depth = count = 0
    try:
        for event, node in ElementTree.iterparse(
            BytesIO(data), events=("start", "end", "pi"), forbid_dtd=True
        ):
            if event == "pi":
                return False
            if event == "end":
                node.clear()
                depth -= 1
                continue
            if not count and node.tag != "{http://www.w3.org/2000/svg}svg":
                return False
            count += 1
            depth += 1
            if depth > 100 or count > 50_000:
                return False
            tag = node.tag.rsplit("}", 1)[-1].lower()
            if tag in {
                "script",
                "foreignobject",
                "iframe",
                "object",
                "embed",
                "set",
                "animate",
                "animatemotion",
                "animatetransform",
                "animatecolor",
            }:
                return False
            for name, value in node.attrib.items():
                attr = name.rsplit("}", 1)[-1].lower()
                if attr.startswith("on") or attr in {"base", "src"}:
                    return False
                if attr == "href" and not value.strip().startswith("#"):
                    return False
        return count > 0
    except (ElementTree.ParseError, DefusedXmlException, ValueError, LookupError):
        return False


def valid_text(data: bytes, kind: str) -> bool:
    try:
        text = data.decode("utf-8-sig")
        if "\x00" in text:
            return False
        if kind == "application/json":
            json.loads(text)
        return True
    except (ValueError, RecursionError):
        return False


def _boxes(data: memoryview) -> Iterator[tuple[bytes, memoryview]]:
    # velikost zahrnuje hlavicku, nula oznacuje posledni blok
    offset = 0
    while offset < len(data):
        if len(data) - offset < 8:
            raise ValueError
        size = int.from_bytes(data[offset : offset + 4])
        name = bytes(data[offset + 4 : offset + 8])
        header = 8
        if size == 1:
            size = int.from_bytes(data[offset + 8 : offset + 16])
            header = 16
        elif size == 0:
            size = len(data) - offset
        if size < header or offset + size > len(data):
            raise ValueError
        yield name, data[offset + header : offset + size]
        offset += size


def _track_types(movie: memoryview) -> Iterator[bytes]:
    # typ stopy cteme jen z handleru uvnitr trak/mdia
    for entry, track in _boxes(movie):
        if entry != b"trak":
            continue
        for field, info in _boxes(track):
            if field != b"mdia":
                continue
            for tag, handler in _boxes(info):
                if tag == b"hdlr" and len(handler) >= 12:
                    yield bytes(handler[8:12])


def _valid_movie(data: bytes, kind: str) -> bool:
    if data[4:8] != b"ftyp" or not 16 <= int.from_bytes(data[:4]) <= len(data):
        return False
    tracks: set[bytes] = set()
    media = False
    try:
        for box, body in _boxes(memoryview(data)):
            if box == b"mdat" and body:
                media = True
            elif box == b"moov":
                tracks.update(_track_types(body))
    except ValueError:
        return False
    if kind == "audio/mp4":
        return media and b"soun" in tracks and b"vide" not in tracks
    return media and b"vide" in tracks


def stored_type(data: bytes, kind: str) -> str:
    # exporty z telefonu mohou mit priponu MP4 i pro kontejner QuickTime
    if kind in MOVIE_TYPES:
        return "video/quicktime" if data[8:12] == b"qt  " else "video/mp4"
    return kind


def valid_recording(data: bytes, kind: str) -> bool:
    # kontrolujeme strukturu kontejneru bez spousteni kodeku na serveru
    if len(data) < 16:
        return False
    if kind == "audio/wav":
        return (
            data[:4] == b"RIFF"
            and data[8:12] == b"WAVE"
            and int.from_bytes(data[4:8], "little") + 8 <= len(data)
            and b"fmt " in data
            and b"data" in data
        )
    if kind == "audio/flac":
        return (
            data.startswith(b"fLaC")
            and data[4] & 127 == 0
            and data[5:8] == b"\x00\x00\x22"
            and len(data) > 42
        )
    if kind == "audio/ogg":
        return data.startswith(b"OggS\x00") and any(
            marker in data[:512] for marker in (b"OpusHead", b"\x01vorbis", b"\x7fFLAC")
        )
    if kind in {"audio/mpeg", "audio/aac"}:
        offset = 0
        if data.startswith(b"ID3"):
            if not all(byte < 128 for byte in data[6:10]):
                return False
            for byte in data[6:10]:
                offset = (offset << 7) | byte
            offset += 10
        frame = data[offset : offset + 7]
        if len(frame) < 7 or frame[0] != 255:
            return False
        if kind == "audio/aac":
            size = ((frame[3] & 3) << 11) | (frame[4] << 3) | (frame[5] >> 5)
            return frame[1] & 0xF6 == 0xF0 and 7 < size <= len(data) - offset
        return (
            frame[1] & 0xE6 == 0xE2
            and frame[1] & 0x18 != 8
            and frame[2] >> 4 not in (0, 15)
            and frame[2] & 12 != 12
        )
    if kind == "video/webm":
        return (
            data.startswith(b"\x1aE\xdf\xa3")
            and b"webm" in data[:256]
            and b"\x18S\x80g" in data[:512]
        )
    if kind in MOVIE_TYPES or kind == "audio/mp4":
        return _valid_movie(data, kind)
    return False
