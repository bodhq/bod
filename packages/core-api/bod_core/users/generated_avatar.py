import hashlib
import json
import unicodedata
from functools import lru_cache
from importlib.resources import files
from io import BytesIO
from uuid import UUID

from PIL import Image, ImageChops, ImageDraw, ImageFont

GENERATOR_VERSION = 5
SUPPORTED_VERSIONS = (1, 4, GENERATOR_VERSION)
ACCENTS = ("lime", "cyan", "purple", "pink", "orange", "mint", "yellow", "neutral")


def avatar_name(
    first_name: str | None,
    last_name: str | None,
    display_name: str | None,
    username: str,
) -> str:
    full_name = " ".join(part.strip() for part in (first_name, last_name) if part)
    return (display_name or "").strip() or full_name or username


def normalized_name(name: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def avatar_digest(user_id: UUID, version: int, name: str) -> bytes:
    if version not in SUPPORTED_VERSIONS:
        raise ValueError("Neznámá verze generátoru profilovek.")
    seed = f"bod-avatar:{version}:{user_id}"
    if version >= 4:
        # jmeno urcuje podobu, id odlisuje i ucty se stejnym jmenem
        seed += f":{normalized_name(name)}"
    return hashlib.sha256(seed.encode()).digest()


def generated_key(
    user_id: UUID, version: int = GENERATOR_VERSION, *, name: str = ""
) -> str:
    return avatar_digest(user_id, version, name).hex()[:32] + ".png"


def generated_url(
    user_id: UUID, version: int = GENERATOR_VERSION, *, name: str = ""
) -> str:
    return (
        f"/api/v1/users/{user_id}/avatar/{generated_key(user_id, version, name=name)}"
    )


@lru_cache(maxsize=1)
def avatar_palette() -> dict[str, str]:
    # snimek tokenu obnovuje prikaz generated_avatars --sync-palette
    palette = json.loads(files(__package__).joinpath("avatar-palette.json").read_text())
    return {str(key): str(value) for key, value in palette.items()}


def initial_mask(
    name: str,
    user_id: UUID,
    digest: bytes,
    size: int,
    *,
    version: int = GENERATOR_VERSION,
) -> Image.Image:
    initial = next(
        (
            character.upper()[0]
            for character in normalized_name(name)
            if character.isalnum()
        ),
        user_id.hex[0].upper(),
    )
    # stejny pribaleny font jako ve webu zajistuje shodny vystup i v kontejneru
    font = ImageFont.truetype(
        BytesIO(
            files(__package__).joinpath("fonts/plus-jakarta-sans.ttf").read_bytes()
        ),
        size=round(size * (0.8 if version == 4 else 0.72)),
    )
    font.set_variation_by_axes([800])
    left, top, right, bottom = (round(value) for value in font.getbbox(initial))
    glyph = Image.new("L", (max(1, right - left), max(1, bottom - top)))
    ImageDraw.Draw(glyph).text((-left, -top), initial, font=font, fill=255)
    if version == 4:
        # historicka verze zachovava puvodni meritko a nahodne zuzeni
        height = round(size * 0.54)
        width_factor = 0.90 + int.from_bytes(digest[9:11]) / 65535 * 0.20
        width = min(
            round(size * 0.61),
            round(glyph.width / glyph.height * height * width_factor),
        )
        glyph = glyph.resize((max(1, width), height), Image.Resampling.LANCZOS)
    else:
        # jednotna velikost fontu; cela kresba vcetne diakritiky zustava uprostred
        bounds = glyph.getbbox()
        if bounds is not None:
            glyph = glyph.crop(bounds)
    mask = Image.new("L", (size, size))
    mask.paste(glyph, ((size - glyph.width) // 2, (size - glyph.height) // 2))
    return mask


def render_monogram(
    user_id: UUID,
    name: str,
    digest: bytes,
    *,
    version: int = GENERATOR_VERSION,
) -> Image.Image:
    palette = avatar_palette()
    accent = ACCENTS[digest[0] % len(ACCENTS)]
    color, ink = palette[accent], palette[f"{accent}-ink"]
    size = 1024
    field = Image.new("L", (size, size))
    # jedina velka krivka tvori pro kazdou identitu vlastni dvoubarevny rez
    radius = size * (0.60 + int.from_bytes(digest[1:3]) / 65535 * 0.28)
    center_x = size * (-0.08 + int.from_bytes(digest[3:5]) / 65535 * 0.16)
    center_y = size * (-0.08 + int.from_bytes(digest[5:7]) / 65535 * 0.16)
    ImageDraw.Draw(field).ellipse(
        (center_x - radius, center_y - radius, center_x + radius, center_y + radius),
        fill=255,
    )
    field = field.rotate((digest[7] % 4) * 90)
    # inverze zachovava dve barvy i kontrast inicialy na obou plochach
    mask = ImageChops.difference(
        field, initial_mask(name, user_id, digest, size, version=version)
    )
    return Image.composite(
        Image.new("RGB", (size, size), ink),
        Image.new("RGB", (size, size), color),
        mask,
    ).resize((256, 256), Image.Resampling.LANCZOS)


def render_avatar(
    user_id: UUID, version: int = GENERATOR_VERSION, *, name: str = ""
) -> bytes:
    digest = avatar_digest(user_id, version, name)
    if version >= 4:
        image = render_monogram(user_id, name, digest, version=version)
    else:
        # puvodni verze zustava pouze pro historicke migrace a soubory
        color = tuple(48 + byte % 144 for byte in digest[:3])
        image = Image.new("RGB", (256, 256), (245, 246, 248))
        draw = ImageDraw.Draw(image)
        for y in range(5):
            for x in range(3):
                if digest[3 + y * 3 + x] & 1:
                    for column in {x, 4 - x}:
                        draw.rounded_rectangle(
                            (
                                28 + column * 40,
                                28 + y * 40,
                                60 + column * 40,
                                60 + y * 40,
                            ),
                            radius=6,
                            fill=color,
                        )
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def materialize_avatar(
    user_id: UUID,
    version: int = GENERATOR_VERSION,
    *,
    name: str = "",
) -> str:
    from bod_core.config import settings

    from .avatar_storage import LocalAvatarStorage

    storage = LocalAvatarStorage(settings.media_root)
    key = generated_key(user_id, version, name=name)
    storage.store_generated(key, render_avatar(user_id, version, name=name))
    return storage.url_for(user_id, key)
