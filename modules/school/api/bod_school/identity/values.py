import json
from typing import Any

from bod_core.auth.mfa import cipher


def encrypt(value: Any) -> str:
    return (
        cipher()
        .encrypt(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())
        .decode()
    )


def decrypt(value: str) -> Any:
    return json.loads(cipher().decrypt(value.encode()))
