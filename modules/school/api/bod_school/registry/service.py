from typing import Any

from bod_core.domain.repository import DomainRepository
from bod_core.domain.workflows import record_revision


def student_view(
    row: dict[str, Any],
    account: dict[str, Any] | None = None,
    repo: DomainRepository | None = None,
) -> dict[str, Any]:
    status = "unlinked"
    if row["linked_user_id"] is not None:
        if not account or not account["first_name"] or not account["last_name"]:
            status = "incomplete"
        else:

            def normalize(value: str) -> str:
                return " ".join(value.split()).casefold()

            status = (
                "matches"
                if all(
                    normalize(row[key]) == normalize(account[key])
                    for key in ("first_name", "last_name")
                )
                else "differs"
            )
    from .collection_engine import student_field_status

    fields = student_field_status(repo, row["id"]) if repo is not None else {}
    return (
        row
        | fields
        | {"registration_checked": repo is not None}
        | {
            "revision": record_revision(row),
            "account_first_name": account["first_name"] if account else None,
            "account_last_name": account["last_name"] if account else None,
            "account_name_status": status,
        }
    )
