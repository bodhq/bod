from typing import Any

from bod_core.domain.workflows import record_revision


def view(repo: Any, row: dict[str, Any]) -> dict[str, Any]:
    if "account_id" in row:
        row = row.copy()
        account_id = row.pop("account_id")
    else:
        accounts = repo.rows("users", person_id=row["id"])
        account_id = accounts[0]["id"] if accounts else None
    return row | {
        "account_id": account_id,
        "revision": record_revision(row),
    }
