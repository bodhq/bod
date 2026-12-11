import argparse
import json
import re
import sys
from functools import lru_cache
from importlib.resources import files
from io import BytesIO
from math import cos, pi, sin
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from bod_core.users.generated_avatar import (
    GENERATOR_VERSION,
    SUPPORTED_VERSIONS,
    avatar_palette,
    render_avatar,
)
from PIL import Image, ImageDraw, ImageFont


def sync_palette() -> None:
    root = Path(__file__).resolve().parents[4]
    tokens: dict[str, str] = dict(
        re.findall(
            r"(--bod-[\w-]+):\s*([^;]+);",
            (root / "packages/core-web/src/ui/styles/tokens.css").read_text(),
        )
    )

    def resolve(name: str) -> str:
        value = tokens[name].strip()
        if value.startswith("var("):
            return resolve(value[4:-1])
        if value.startswith("#"):
            return value.lower()
        match = re.fullmatch(r"oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)", value)
        if match is None:
            raise ValueError(f"Nepodporovaný barevný token: {name}")
        lightness, chroma, hue = map(float, match.groups())
        a = chroma * cos(hue * pi / 180)
        b = chroma * sin(hue * pi / 180)
        cone_l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
        cone_m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
        cone_s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3
        linear = (
            4.0767416621 * cone_l - 3.3077115913 * cone_m + 0.2309699292 * cone_s,
            -1.2684380046 * cone_l + 2.6097574011 * cone_m - 0.3413193965 * cone_s,
            -0.0041960863 * cone_l - 0.7034186147 * cone_m + 1.7076147010 * cone_s,
        )
        channels = [
            12.92 * channel
            if channel <= 0.0031308
            else 1.055 * channel ** (1 / 2.4) - 0.055
            for channel in linear
        ]
        return "#" + "".join(f"{round(max(0, min(1, c)) * 255):02x}" for c in channels)

    names = {
        "paper": "--bod-light-surface",
        "light": "--bod-light-canvas",
        "dark": "--bod-dark-canvas",
    }
    for accent in (
        "lime",
        "cyan",
        "purple",
        "pink",
        "orange",
        "mint",
        "yellow",
        "neutral",
    ):
        for suffix, role in (
            ("", "base"),
            ("-ink", "text"),
            ("-accessible", "accessible"),
        ):
            names[f"{accent}{suffix}"] = f"--bod-accents-{accent}-{role}"
    output = root / "packages/core-api/bod_core/users/avatar-palette.json"
    output.write_text(
        json.dumps({key: resolve(name) for key, name in names.items()}, indent=2) + "\n"
    )
    avatar_palette.cache_clear()
    print(f"Paleta profilovek synchronizována: {output}")


def preview(output: Path, version: int) -> None:
    palette = avatar_palette()
    font_data = (
        files("bod_core.users").joinpath("fonts/plus-jakarta-sans.ttf").read_bytes()
    )

    @lru_cache(maxsize=8)
    def font(size: int, weight: int = 500) -> ImageFont.FreeTypeFont:
        face = ImageFont.truetype(BytesIO(font_data), size)
        face.set_variation_by_axes([weight])
        return face

    samples = (
        ("Jan Novák", "jan-novak-1"),
        ("Jan Novák", "jan-novak-2"),
        ("Jana Nováková", "jana-novakova"),
        ("Jakub Svoboda", "jakub-svoboda"),
        ("Anna Procházková", "anna-prochazkova"),
        ("Adam Dvořák", "adam-dvorak"),
        ("Petr Veselý", "petr-vesely"),
        ("Tereza Kučerová", "tereza-kucerova"),
        ("Šimon Horák", "simon-horak"),
        ("Eliška Němcová", "eliska-nemcova"),
        ("David Pokorný", "david-pokorny"),
        ("Klára Marková", "klara-markova"),
        ("Matěj Král", "matej-kral"),
        ("Žofie Malá", "zofie-mala"),
        ("Ondřej Beneš", "ondrej-benes"),
        ("Lucie Fialová", "lucie-fialova"),
    )
    image = Image.new("RGB", (1600, 1120), palette["light"])
    draw = ImageDraw.Draw(image)
    draw.text(
        (40, 26),
        "Profilovky odvozené ze jména",
        font=font(32, 800),
        fill=palette["dark"],
    )
    draw.text(
        (40, 72),
        "Vlastní iniciála a barevný řez. "
        "První dva účty mají stejné jméno, ale jiné ID.",
        font=font(19),
        fill=palette["dark"],
    )
    for panel, background in enumerate((palette["light"], palette["dark"])):
        top = 120 + panel * 500
        foreground = palette["dark"] if panel == 0 else palette["paper"]
        draw.rectangle((0, top, 1600, top + 500), fill=background)
        draw.text(
            (40, top + 8),
            "Světlé rozhraní" if panel == 0 else "Tmavé rozhraní",
            font=font(18, 700),
            fill=foreground,
        )
        for index, (name, identity) in enumerate(samples):
            avatar = Image.open(
                BytesIO(
                    render_avatar(
                        uuid5(NAMESPACE_URL, f"bod-avatar-preview:{identity}"),
                        version,
                        name=name,
                    )
                )
            )
            center = 100 + (index % 8) * 200
            row_top = top + 50 + (index // 8) * 220
            for size, x, y in (
                (104, center - 52, row_top),
                (48, center - 64, row_top + 145),
                (32, center - 4, row_top + 153),
                (24, center + 40, row_top + 157),
            ):
                resized = avatar.resize((size, size), Image.Resampling.LANCZOS)
                mask = Image.new("L", (size * 4, size * 4), 0)
                ImageDraw.Draw(mask).ellipse(
                    (0, 0, size * 4 - 1, size * 4 - 1), fill=255
                )
                image.paste(
                    resized, (x, y), mask.resize((size, size), Image.Resampling.LANCZOS)
                )
            draw.text(
                (center, row_top + 112),
                name,
                anchor="mt",
                font=font(16, 600),
                fill=foreground,
            )
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)
    print(f"Náhled profilovek: {output}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Náhled a doplnění generovaných profilovek."
    )
    parser.add_argument("--preview", type=Path)
    parser.add_argument("--sync-palette", action="store_true")
    parser.add_argument(
        "--version",
        type=int,
        choices=SUPPORTED_VERSIONS,
        default=GENERATOR_VERSION,
    )
    arguments = parser.parse_args()
    if arguments.sync_palette:
        sync_palette()
        if not arguments.preview:
            return
    if arguments.preview:
        preview(arguments.preview, arguments.version)
        return
    from bod_core.access.repository import AccessRepository
    from bod_core.access.services import AccessService
    from bod_core.database import engine
    from bod_core.users.avatar_service import AvatarService
    from server.database import init_db
    from sqlalchemy.exc import OperationalError
    from sqlmodel import Session

    try:
        init_db()
        with Session(engine) as session:
            changed = AvatarService(
                AccessService(AccessRepository(session))
            ).backfill_generated(arguments.version)
    except OperationalError:
        print(
            "Aktualizace profilovek se nezdařila. Ověř DATABASE_URL a dostupnost "
            "PostgreSQL. Lokální databázi spustí: "
            "docker compose -f deploy/compose.dev.yml up -d",
            file=sys.stderr,
        )
        raise SystemExit(1) from None
    print(f"Aktualizováno generovaných profilovek: {changed}")


if __name__ == "__main__":
    main()
