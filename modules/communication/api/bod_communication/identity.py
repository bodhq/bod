from typing import Literal

from bod_core.config import settings
from bod_core.operations.schemas import RevisionCommand
from bod_core.users.avatar_storage import MAX_AVATAR_BYTES, LocalAvatarStorage
from pydantic import Field


class Rename(RevisionCommand):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=500)


class ChannelIdentity(Rename):
    position: int | None = Field(default=None, ge=0, le=100000)
    archived: bool | None = None


class TeamIdentity(Rename):
    avatar_action: Literal["keep", "replace", "remove"] = "keep"
    image_base64: str | None = Field(
        default=None, max_length=4 * ((MAX_AVATAR_BYTES + 2) // 3), repr=False
    )


def storage() -> LocalAvatarStorage:
    return LocalAvatarStorage(settings.media_root / "communication")
