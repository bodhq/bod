"""kontrola obsahu v lokalnim clamd pred zapisem prilohy."""

import socket
from time import monotonic

from bod_core.config import settings
from bod_core.exceptions import AppException, ErrorCode


def scan(data: bytes) -> None:
    deadline = monotonic() + 30

    def remaining() -> float:
        seconds = deadline - monotonic()
        if seconds <= 0:
            raise TimeoutError
        return seconds

    try:
        address = (settings.clamav_host or "127.0.0.1", settings.clamav_port)
        with socket.create_connection(address, timeout=3) as client:
            client.sendall(b"zINSTREAM\0")
            for start in range(0, len(data), 65536):
                client.settimeout(remaining())
                chunk = data[start : start + 65536]
                client.sendall(len(chunk).to_bytes(4, "big") + chunk)
            client.sendall(bytes(4))
            response = bytearray()
            while not response.endswith(b"\0") and len(response) < 4096:
                client.settimeout(remaining())
                part = client.recv(4096)
                if not part:
                    break
                response.extend(part)
        if response == b"stream: OK\0":
            return
        if response.startswith(b"stream: ") and response.endswith(b" FOUND\0"):
            raise AppException(
                422,
                ErrorCode.MEDIA_SCAN_REJECTED,
                "Antivirová kontrola soubor odmítla.",
            )
    except OSError:
        pass
    raise AppException(
        503,
        ErrorCode.MEDIA_SCAN_UNAVAILABLE,
        "Antivirovou kontrolu se nepodařilo dokončit.",
    )
