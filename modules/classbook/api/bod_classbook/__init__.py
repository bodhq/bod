"""Public PyPA entry point of the classbook agenda."""

import json
from importlib.metadata import version
from importlib.resources import files
from pathlib import Path

from bod_module_kit import Plugin


def plugin() -> Plugin:
    resource = files(__name__).joinpath("module.json")
    source = Path(__file__).resolve().parents[2] / "module.json"
    manifest = json.loads(
        resource.read_text() if resource.is_file() else source.read_text()
    )
    return Plugin(
        namespace=__name__,
        version=version("bod-classbook"),
        manifest=manifest,
    )
