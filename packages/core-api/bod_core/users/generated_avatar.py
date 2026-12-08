import hashlib
from io import BytesIO
from uuid import UUID

from PIL import Image, ImageDraw

GENERATOR_VERSION = 1


def generated_key(user_id: UUID) -> str:
    digest = hashlib.sha256(
        f"bod-avatar:{GENERATOR_VERSION}:{user_id}".encode()
    ).hexdigest()
    return digest[:32] + ".png"


def generated_url(user_id: UUID) -> str:
    return f"/api/v1/users/{user_id}/avatar/{generated_key(user_id)}"


def render_avatar(user_id: UUID) -> bytes:
    digest = hashlib.sha256(
        f"bod-avatar:{GENERATOR_VERSION}:{user_id}".encode()
    ).digest()
    color = tuple(48 + byte % 144 for byte in digest[:3])
    image = Image.new("RGB", (256, 256), (245, 246, 248))
    draw = ImageDraw.Draw(image)
    for y in range(5):
        for x in range(3):
            if digest[3 + y * 3 + x] & 1:
                for column in {x, 4 - x}:
                    draw.rounded_rectangle(
                        (28 + column * 40, 28 + y * 40, 60 + column * 40, 60 + y * 40),
                        radius=6,
                        fill=color,
                    )
    output = BytesIO()
    image.save(output, format="PNG", optimize=False)
    return output.getvalue()
