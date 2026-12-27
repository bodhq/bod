"""ciselniky pro import studijnich udalosti bez zavislosti na vykazovem obdobi."""

import json
from functools import lru_cache
from pathlib import Path

from bod_core.operations.service import digest

ADMISSIONS = {"started", "transfer_in"}
DEPARTURES = {"ended", "transfer_out"}
CHANGES = {"field_changed", "form_changed"}


@lru_cache(maxsize=1)
def code_indexes() -> dict[str, list[str]]:
    codes: dict[str, list[str]] = json.loads(
        Path(__file__).with_name("study_codes.json").read_text(encoding="utf-8")
    )
    return codes


def bundle_revision() -> str:
    return digest(code_indexes())
