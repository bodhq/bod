from typing import Any

from bod_core.domain.workflows import record_revision


def view(repo: Any, row: dict[str, Any]) -> dict[str, Any]:
    accounts = repo.rows("users", person_id=row["id"])
    return row | {
        "account_id": accounts[0]["id"] if accounts else None,
        "revision": record_revision(row),
    }
