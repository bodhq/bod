"""ciselniky pro import studijnich udalosti bez zavislosti na vykazovem obdobi."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Literal, Protocol

from bod_core.config import settings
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


class CodedEvent(Protocol):
    @property
    def event_type(self) -> str: ...

    field_code: str | None
    form_code: str | None
    reason_code: str | None


def check_codes(
    event: CodedEvent, *, importing: bool
) -> dict[str, Literal["missing", "unknown", "valid"]]:
    """Existing partial records remain readable when the school tightens input rules."""
    complete = importing or settings.require_complete_study_events
    kind = event.event_type
    catalogs = {}
    if (complete and kind in ADMISSIONS) or kind == "form_changed" or event.form_code:
        catalogs["form_code"] = "RAFS"
    if (complete and kind in ADMISSIONS) or kind == "field_changed" or event.field_code:
        catalogs["field_code"] = "RASO"
    if complete or event.reason_code:
        if kind in DEPARTURES:
            catalogs["reason_code"] = "RAUV"
        elif kind in ADMISSIONS:
            catalogs["reason_code"] = "RAZV"
        elif event.reason_code:
            catalogs["reason_code"] = "RAKZ" if kind in CHANGES else "unspecified"

    indexes = code_indexes()
    result: dict[str, Literal["missing", "unknown", "valid"]] = {}
    for key, catalog in catalogs.items():
        value = getattr(event, key)
        if not value or not value.strip():
            result[key] = "missing"
        else:
            result[key] = "valid" if value in indexes.get(catalog, []) else "unknown"
    return result
