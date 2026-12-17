from typing import Any

from bod_core.domain.workflows import record_revision


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}
