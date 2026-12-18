from typing import Any
from uuid import UUID

from bod_core.domain.schemas import DomainRead


class IdentityCard(DomainRead):
    name: str
    handle: str
    display_label: str
    avatar_url: str | None = None
    can_start_dm: bool


def identity_card(
    identity: UUID,
    name: str | None,
    avatar_url: str | None,
    can_start_dm: bool,
    *,
    account: bool = True,
) -> dict[str, Any]:
    handle = ("@u" if account else "@p") + identity.hex[:12]
    name = (name or "").strip()
    return {
        "name": name or handle,
        "handle": handle,
        "display_label": f"{name} ({handle})" if name else handle,
        "avatar_url": avatar_url,
        "can_start_dm": can_start_dm,
    }


def account_card(row: Any, viewer: UUID, *, show_avatar: bool = True) -> dict[str, Any]:
    identity = row.get("user_id") or row["id"]
    name = row["display_name"] or " ".join(
        filter(None, [row["first_name"], row["last_name"]])
    )
    return identity_card(
        identity,
        name,
        row["avatar_url"] if show_avatar else None,
        row["is_active"] and identity != viewer,
    )
