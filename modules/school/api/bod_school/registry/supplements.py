"""M8 supplementary files. Only explicitly selected records enter each file."""

import base64
import hashlib
import hmac
import json
import re
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from bod_core.config import settings
from bod_core.domain.schemas import DomainInput
from bod_core.operations.service import digest
from pydantic import Field

from .report_profile import (
    FIELDS,
    ReportField,
    ReportIssue,
    parse_date,
    validate_record,
)

FileType = Literal["SS.026", "SSa.026", "PO.026"]
SupplementType = Literal["SSa.026", "PO.026"]
CODES_SHA256 = "d52f3a250ac7bfd1606f5a5a78c6ec5dcf4647c1b3e76a61673a3edf1addeef2"


class SupplementRow(DomainInput):
    record_id: UUID = Field(description="ID aktuální verze výkazové věty SS.026.")
    attributes: dict[str, str | None] = Field(max_length=20)


class SupplementInput(DomainInput):
    ssa_026: list[SupplementRow] = Field(default_factory=list, max_length=10000)
    po_026: list[SupplementRow] = Field(default_factory=list, max_length=10000)


@dataclass(frozen=True)
class FileLayout:
    version: FileType
    suffix: str
    fields: tuple[ReportField, ...]
    structure_sha256: str
    editable: tuple[str, ...] = ()


def _ssa() -> tuple[ReportField, ...]:
    additions = {
        "CAST": (ReportField("KOD_ZAKA", "text", True, 10),),
        "STPR": (
            ReportField("POSTIZ1", "text", False, 2, 2, "RAZP"),
            ReportField("POSTIZ2", "text", False, 2, 2, "RAZP"),
            ReportField("VICE_VAD", "text", False, 1),
        ),
        "TRIDA": (ReportField("TYP_TR", "text", True, 5, 5),),
        "JAZ4": (
            ReportField("INDI", "text", True, 1, 1, "RAIP"),
            ReportField("NADANI", "text", True, 1),
            ReportField("SZ", "text", True, 7),
            ReportField("ZZ", "text", True, 1),
        ),
        "FIN": (
            ReportField("ID_ZNEV", "text", False, 13, 7),
            ReportField("PSPO", "text", False, 1),
            ReportField("PRODL_DV", "text", True, 1),
            ReportField("UPR_VYST", "text", True, 1),
        ),
    }
    # Keep an explicit allowlist. New identifying fields in SS must never be
    # copied into anonymous files by default.
    common = [
        "RDAT",
        "IZO",
        "CAST",
        "POHLAVI",
        "DAT_NAROZ",
        "KSTPR",
        "STPR",
        "OKRESB",
        "ODHL",
        "IZOZ",
        "STUPEN",
        "ZAHDAT",
        "KOD_ZAH",
        "UKONDAT",
        "KOD_UKON",
        "LET_PSD",
        "ROCNIK",
        "PRIZN_ST",
        "ZPUSOB",
        "PRERUS",
        "TRIDA",
        "OBOR",
        "DRST",
        "DELST",
        "FST",
        "JAZYK_O",
        "JAZ1",
        "JAZ2",
        "JAZ3",
        "JAZ4",
        "FIN",
        "KOD_ZK",
        "KOD_OPAK",
        "JAZM",
        "VYSLCELK",
        "ZKDAT",
        "KOD_ZMEN",
        "ZMENDAT",
        "KOD_VETY",
        "PLAT_ZAC",
        "PLAT_KON",
    ]
    fields = {field.name: field for field in FIELDS}
    return tuple(
        field for key in common for field in (fields[key], *additions.get(key, ()))
    )


_PO = (
    ReportField("RDAT", "date", True),
    ReportField("RED_IZO", "text", True, 9, 9),
    ReportField("IZO", "text", True, 9, 9),
    ReportField("CAST", "text", True, 2, 2),
    ReportField("KOD_ZAKA", "text", True, 10),
    ReportField("TT", "text", True, 1),
    ReportField("SPECIF", "text", False, 1),
    ReportField("OBOR", "text", True, 8, 7, "RASO"),
    ReportField("DRP", "text", False, 1, 1, "NAZP"),
    ReportField("TP", "text", False, 1),
    ReportField("IZO_SPZ", "text", True, 9, 9),
    ReportField("DAT_VYD", "date", True),
    ReportField("DAT_KPD", "date", True),
    ReportField("PSPO", "text", True, 1),
    ReportField("KOD_NFN", "text", True, 10, 9, "RAPP"),
    ReportField("FPP", "text", False, 1),
    ReportField("FN", "text", True, 1),
    ReportField("DAT_ZAH", "date", True),
    ReportField("DAT_UKON", "date", True),
    ReportField("KOD_ZMEN", "text", True, 1, 1, "RAKZ"),
    ReportField("ZMENDAT", "date", True, allow_blank=True),
    ReportField("PLAT_ZAC", "date", True),
    ReportField("PLAT_KON", "date", True, allow_blank=True),
    ReportField("ID_ZNEV", "text", True, 13, 7),
)

SSA = FileLayout(
    "SSa.026",
    "a",
    _ssa(),
    "6e62ef21ed1b12fbf2a7283303ea66712bfc14d32ee51d161ea71d8b2dd748cb",
    ("TYP_TR", "INDI", "NADANI", "SZ", "ZZ", "ID_ZNEV", "PSPO", "PRODL_DV", "UPR_VYST"),
)
PO = FileLayout(
    "PO.026",
    "b",
    _PO,
    "6df9208253b2558b11ea1a502f462c8a9279449806bace539b766a0fc5515f3e",
    (
        "TT",
        "IZO_SPZ",
        "DAT_VYD",
        "DAT_KPD",
        "KOD_NFN",
        "FPP",
        "FN",
        "DAT_ZAH",
        "DAT_UKON",
        "KOD_ZMEN",
        "ZMENDAT",
        "PLAT_ZAC",
        "PLAT_KON",
    ),
)
LAYOUTS = {item.version: item for item in (SSA, PO)}


def definitions() -> list[dict[str, Any]]:
    return [
        {
            "version": layout.version,
            "suffix": layout.suffix,
            "fields": [
                asdict(field) | {"generated": field.name not in layout.editable}
                for field in layout.fields
            ],
            "structure_url": "https://msmt.gov.cz/media/wp-content/uploads/2026/09/stru_"
            + layout.version
            + ".pdf",
            "structure_sha256": layout.structure_sha256,
            "codes_sha256": CODES_SHA256,
        }
        for layout in LAYOUTS.values()
    ]


@lru_cache(maxsize=1)
def codes() -> dict[str, frozenset[str]]:
    content = (Path(__file__).parent / "data" / "supplement_codes.json").read_bytes()
    if hashlib.sha256(content).hexdigest() != CODES_SHA256:
        raise RuntimeError("Číselníky příloh neodpovídají ověřenému otisku.")
    return {key: frozenset(values) for key, values in json.loads(content).items()}


def _valid_identifier(value: str) -> bool:
    return (
        len(value) in (7, 13)
        and value[0] in "01"
        and value[5] in "0KZV"
        and value[6] in "012"
        and all(
            value[i : i + 2] in codes()["RAZN"]
            for i in (1, 3, *range(7, len(value), 2))
        )
    )


def validate_supplement(
    layout: FileLayout, attrs: dict[str, str | None]
) -> list[ReportIssue]:
    findings = validate_record(attrs, fields=layout.fields, extra_codes=codes())

    def invalid(field: str) -> None:
        findings.append(
            ReportIssue(
                code="registry_supplement_value_invalid",
                field=field,
                path=["attributes", field],
            )
        )

    identifier = attrs.get("ID_ZNEV")
    if identifier and not _valid_identifier(identifier):
        invalid("ID_ZNEV")
    patterns = {"KOD_ZAKA": r"[A-Za-z0-9_-]{1,10}"}
    if layout == SSA:
        patterns.update(
            TYP_TR=r"...A[012]",
            VICE_VAD="[01]",
            NADANI="[01]",
            ZZ="[01]",
            SZ=r"0|[0124]{7}",
            PSPO="[1-5]",
            PRODL_DV="[012]",
            UPR_VYST="[01]",
        )
        if (attrs.get("TYP_TR") or "")[:3] not in codes()["RATT"]:
            invalid("TYP_TR")
        if identifier and attrs.get("PSPO") not in {"2", "3", "4", "5"}:
            invalid("PSPO")
        if not identifier and attrs.get("PSPO") in {"2", "3", "4", "5"}:
            invalid("ID_ZNEV")
        if (attrs.get("PLAT_ZAC") or "") < "2026-09-01":
            patterns["SZ"] = r"[0KZV]|[0124]{7}"
    else:
        patterns.update(
            RED_IZO="[0-9]{9}",
            TT="[BZ]",
            SPECIF="[456]",
            TP="[01]",
            IZO_SPZ="[0-9]{9}",
            PSPO="[2-5]",
            KOD_NFN=r".{6}A..",
            FPP="[abc]",
            FN="[01]",
        )
        for start, end in (("DAT_VYD", "DAT_KPD"), ("DAT_ZAH", "DAT_UKON")):
            first, last = parse_date(attrs.get(start)), parse_date(attrs.get(end))
            if first and last and first > last:
                invalid(end)
        if (attrs.get("KOD_NFN") or "").startswith("0"):
            if attrs.get("FPP"):
                invalid("FPP")
        elif attrs.get("FN") == "1" and attrs.get("FPP") != "b":
            invalid("FN")
    for field, pattern in patterns.items():
        value = attrs.get(field)
        if value and not re.fullmatch(pattern, value):
            invalid(field)
    return findings


def _student_code(izo: str, student_id: str) -> str:
    # Stable within an installation, independent of collection, part and date.
    key = settings.credential_encryption_key
    if key is None:
        raise RuntimeError("Nelze vytvořit kód žáka.")
    value = hmac.digest(
        key.get_secret_value().encode(),
        f"bod:registry:kod_zaka:{izo}:{student_id}".encode(),
        "sha256",
    )
    return base64.b32encode(value).decode()[:10]


def prepare_supplements(
    data: SupplementInput,
    records: list[dict[str, Any]],
    red_izo: str,
    scope: dict[str, Any],
    issues: list[ReportIssue],
) -> dict[str, list[dict[str, Any]]]:
    index = {r["record_id"]: r for r in records}
    linked: dict[str, dict[str, str | None]] = {}
    owners: dict[str, str] = {}
    result: dict[str, list[dict[str, Any]]] = {}
    for key, layout, rows in (
        ("ssa_026", SSA, data.ssa_026),
        ("po_026", PO, data.po_026),
    ):
        required = scope[key]["required"]
        if bool(rows) != required:
            issues.append(
                ReportIssue(code="registry_supplement_scope_mismatch", field=key)
            )
            continue
        if not required:
            continue
        result[layout.version] = []
        seen: set[str] = set()
        for i, row in enumerate(rows):
            path = ["supplements", key, str(i)]
            ref = str(row.record_id)
            source = index.get(ref)
            if not source or (layout == SSA and ref in linked):
                issues.append(
                    ReportIssue(code="registry_supplement_record_invalid", path=path)
                )
                continue
            if row.attributes.keys() - set(layout.editable):
                issues.append(
                    ReportIssue(code="registry_supplement_field_forbidden", path=path)
                )
                continue
            primary = source["attributes"]
            if layout == SSA:
                student_id = source["student_id"]
                code = _student_code(primary["IZO"], student_id)
                if owners.setdefault(code, student_id) != student_id:
                    issues.append(
                        ReportIssue(
                            code="registry_supplement_code_collision", path=path
                        )
                    )
                    continue
                attrs = {f.name: primary.get(f.name) for f in SSA.fields}
                attrs.update(row.attributes, KOD_ZAKA=code)
                linked[ref] = attrs
            else:
                if (
                    ref not in linked
                    or primary.get("KOD_VETY") != "1"
                    or primary.get("PLAT_KON")
                ):
                    issues.append(
                        ReportIssue(code="registry_supplement_link_missing", path=path)
                    )
                    continue
                attrs = {
                    name: linked[ref].get(name)
                    for name in (
                        "RDAT",
                        "IZO",
                        "CAST",
                        "OBOR",
                        "KOD_ZAKA",
                        "PSPO",
                        "ID_ZNEV",
                    )
                }
                attrs.update(row.attributes, RED_IZO=red_izo)
            fingerprint = digest(attrs)
            if fingerprint in seen:
                issues.append(
                    ReportIssue(code="registry_xml_record_duplicate", path=path)
                )
            seen.add(fingerprint)
            for issue in validate_supplement(layout, attrs):
                issues.append(issue.model_copy(update={"path": [*path, *issue.path]}))
            result[layout.version].append({"attributes": attrs})
    return result
