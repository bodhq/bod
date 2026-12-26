import hashlib
import json
import re
from dataclasses import asdict, dataclass
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

# pouze tvorba XML; neduveryhodny vstup cte vyhradne defusedxml
from xml.etree import ElementTree as XmlWriter  # nosec B405
from zoneinfo import ZoneInfo

from bod_core.auth.mfa import cipher
from bod_core.domain.schemas import DomainRead
from bod_core.operations.service import digest
from pydantic import Field

PROFILE_ID = "cz_ss_026"
PROFILE_VERSION = "SS.026"
REFERENCE_DATE = date(2026, 9, 30)
WINDOW_START = date(2025, 10, 1)
STRUCTURE_URL = "https://msmt.gov.cz/media/wp-content/uploads/2026/09/stru_SS.026.pdf"
STRUCTURE_SHA256 = "2c6a4bbd4d9c1311ac236138eabafaefdf4b34266fbc4ed34e6c282386f57660"
METHODOLOGY_SHA256 = "8512a85fa49b60405bb4496691362bd6ac750f50b6ceaab5eae9be0acc50a6db"
CODE_BUNDLE_FILE_SHA256 = (
    "2c0e6ea5d1ac1a098e14a346b10a86dffb14662e28a5018b2872826985de12e1"
)
METHODOLOGY_URL = (
    "https://msmt.gov.cz/media/wp-content/uploads/2026/09/2026_metodicke_poznamky.pdf"
)


@dataclass(frozen=True)
class ReportField:
    name: str
    type: Literal["text", "integer", "date"]
    required: bool
    max_length: int | None = None
    min_length: int | None = None
    code_list: str | None = None
    generated: bool = False
    allow_blank: bool = False


FIELDS = (
    ReportField("RDAT", "date", True, generated=True),
    ReportField("IZO", "text", True, 9, 9, generated=True),
    ReportField("CAST", "text", True, 2, 2, generated=True),
    ReportField("RODC", "text", True, 10, 9),
    ReportField("POHLAVI", "text", True, 1, 1, "RAPO"),
    ReportField("DAT_NAROZ", "text", True, 6, 6),
    ReportField("KSTPR", "text", True, 1, 1, "RAKO"),
    ReportField("STPR", "text", True, 3, 3, "RAST"),
    ReportField("STITEK", "text", False, 9, 9),
    ReportField("OBECB", "text", True, 6, 6, "RAUJ"),
    ReportField("OKRESB", "text", True, 6, 6, "RAOR"),
    ReportField("ODHL", "text", True, 3, 3, "RAPZ"),
    ReportField("IZOZ", "text", True, 9, 9),
    ReportField("STUPEN", "text", True, 1, 1, "RAKK"),
    ReportField("ZAHDAT", "date", True),
    ReportField("KOD_ZAH", "text", True, 1, 1, "RAZV"),
    ReportField("UKONDAT", "date", False),
    ReportField("KOD_UKON", "text", False, 1, 1, "RAUV"),
    ReportField("LET_PSD", "integer", True, 1),
    ReportField("ROCNIK", "text", True, 1, 1, "RARO"),
    ReportField("PRIZN_ST", "text", True, 1, 1, "RAPV"),
    ReportField("ZPUSOB", "text", False, 2, 2, "RASD"),
    ReportField("PRERUS", "integer", True, 2),
    ReportField("TRIDA", "text", True, 25, 1),
    ReportField("OBOR", "text", True, 8, 7, "RASO"),
    ReportField("DRST", "text", True, 2, 2, "RADV"),
    ReportField("DELST", "text", True, 2, 2, "RADS"),
    ReportField("FST", "text", True, 2, 2, "RAFS"),
    ReportField("JAZYK_O", "text", True, 2, 2, "RAJO"),
    ReportField("JAZ1", "text", True, 2, 2, "RACJ"),
    ReportField("JAZ2", "text", False, 2, 2, "RACJ"),
    ReportField("JAZ3", "text", False, 2, 2, "RACJ"),
    ReportField("JAZ4", "text", False, 2, 2, "RACJ"),
    ReportField("FIN", "text", True, 1, 1, "RAFZ"),
    ReportField("OML_H", "integer", False, 3),
    ReportField("NEOML_H", "integer", False, 3),
    ReportField("KOD_ZK", "text", False, 1, 1, "RADZ"),
    ReportField("KOD_OPAK", "text", False, 1, 1, "RAVZ"),
    ReportField("JAZM", "text", False, 2, 2, "RACJ"),
    ReportField("VYSLCELK", "text", False, 1, 1, "RAUN"),
    ReportField("ZKDAT", "date", False),
    ReportField("SERIE_V", "text", False, 5, 1),
    ReportField("CTISK_V", "text", False, 10, 6),
    ReportField("SERIE_L", "text", False, 5, 1),
    ReportField("CTISK_L", "text", False, 10, 6),
    ReportField("KOD_ZMEN", "text", True, 1, 1, "RAKZ"),
    ReportField("ZMENDAT", "date", False),
    ReportField("KOD_VETY", "text", True, 1, 1, "RAKV"),
    ReportField("PLAT_ZAC", "date", True, generated=True),
    ReportField("PLAT_KON", "date", True, generated=True, allow_blank=True),
)
EDITABLE_FIELDS = {field.name for field in FIELDS if not field.generated}


class ReportIssue(DomainRead):
    item_id: str | None = None
    correction_path: str | None = None
    code: str
    severity: Literal["error", "warning"] = "error"
    person_id: str | None = None
    student_id: str | None = None
    record_id: str | None = None
    field: str | None = None
    path: list[str] = Field(default_factory=list)
    context: dict[str, Any] = Field(default_factory=dict)


@lru_cache(maxsize=1)
def code_bundle() -> dict[str, Any]:
    content = (Path(__file__).parent / "data" / "ss_026_code_lists.json").read_bytes()
    if hashlib.sha256(content).hexdigest() != CODE_BUNDLE_FILE_SHA256:
        raise RuntimeError("Balík číselníků neodpovídá ověřenému otisku.")
    value: dict[str, Any] = json.loads(content)
    return value


def bundle_revision() -> str:
    return digest(code_bundle())


def definition() -> dict[str, Any]:
    from .supplements import definitions

    return {
        "id": PROFILE_ID,
        "version": PROFILE_VERSION,
        "local_rules_version": 3,
        "reference_date": REFERENCE_DATE.isoformat(),
        "window_start": WINDOW_START.isoformat(),
        "fields": [asdict(field) for field in FIELDS],
        "structure_url": STRUCTURE_URL,
        "structure_sha256": STRUCTURE_SHA256,
        "methodology_url": METHODOLOGY_URL,
        "methodology_sha256": METHODOLOGY_SHA256,
        "code_source_url": code_bundle()["source_url"],
        "code_source_sha256": code_bundle()["source_sha256"],
        "code_bundle_revision": bundle_revision(),
        "coverage": "ss_026_with_supplements_single_concurrent_study_track",
        "additional_files_supported": True,
        "supplementary_layouts": definitions(),
        "official_xsd_available": False,
        "xml_encoding": "windows-1250",
        "external_validation_automatic": False,
        "school_and_expert_confirmation_required": True,
    }


def profile_revision() -> str:
    return digest(definition())


def encrypt(value: Any) -> str:
    return (
        cipher()
        .encrypt(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())
        .decode()
    )


def decrypt(value: str) -> Any:
    return json.loads(cipher().decrypt(value.encode()))


def parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        result = date.fromisoformat(value)
        return result if result.isoformat() == value else None
    except ValueError:
        return None


@lru_cache(maxsize=1)
def code_indexes() -> dict[str, dict[str, dict[str, str]]]:
    return {
        name: {entry["code"]: entry for entry in source["entries"]}
        for name, source in code_bundle()["lists"].items()
    }


def validate_record(
    attributes: dict[str, str | None],
    *,
    fields: tuple[ReportField, ...] = FIELDS,
    extra_codes: dict[str, frozenset[str]] | None = None,
) -> list[ReportIssue]:
    issues = []

    def issue(
        code: str,
        field: str,
        severity: Literal["error", "warning"] = "error",
        **context: Any,
    ) -> None:
        issues.append(
            ReportIssue(
                code=code,
                field=field,
                path=["attributes", field],
                severity=severity,
                context=context,
            )
        )

    available = {field.name for field in fields}
    for key in attributes.keys() - available:
        issue("registry_field_unknown", key)
    record_kind = attributes.get("KOD_VETY")
    for field in fields:
        value = attributes.get(field.name)
        if value is None or value == "":
            if field.required and not field.allow_blank:
                issue("registry_field_required", field.name)
            continue
        if value.strip() != value or any(ord(char) < 32 for char in value):
            issue("registry_field_characters_invalid", field.name)
        if (
            field.max_length is not None
            and not (field.min_length or 1) <= len(value) <= field.max_length
        ):
            issue(
                "registry_field_length_invalid",
                field.name,
                minimum=field.min_length or 1,
                maximum=field.max_length,
            )
        if field.type == "integer" and not re.fullmatch(r"[0-9]+", value):
            issue("registry_integer_invalid", field.name)
        if field.type == "date" and parse_date(value) is None:
            issue("registry_date_invalid", field.name)
        if field.code_list:
            known_code = (
                value in extra_codes[field.code_list]
                if extra_codes and field.code_list in extra_codes
                else value in code_indexes()[field.code_list]
            )
            foreign = (
                field.name == "OKRESB"
                and value.startswith("999")
                and value[3:] in code_indexes()["RAST"]
            )
            if not known_code and not foreign:
                issue("registry_code_invalid", field.name, code_list=field.code_list)
    national_id = attributes.get("RODC") or ""
    if national_id and not re.fullmatch(
        r"[0-9]{6}(?:[0-9]{3,4}|[XY][0-9]{3})", national_id
    ):
        issue("registry_national_id_invalid", "RODC")
    birth = attributes.get("DAT_NAROZ") or ""
    if birth and not re.fullmatch(r"[0-9]{4}(?:aa|bb)", birth):
        issue("registry_birth_period_invalid", "DAT_NAROZ")
    elif birth and national_id and national_id[:2] != birth[2:4]:
        issue("registry_birth_period_mismatch", "DAT_NAROZ")
    if birth and re.fullmatch(r"[0-9]{4}(?:aa|bb)", birth) and national_id:
        raw_month = int(national_id[2:4]) if national_id[2:4].isdigit() else 0
        month = raw_month - (
            70
            if raw_month > 70
            else 50
            if raw_month > 50
            else 20
            if raw_month > 20
            else 0
        )
        try:
            date(int(birth[:4]), month, int(national_id[4:6]))
        except ValueError:
            issue("registry_national_id_birth_invalid", "RODC")
        if 1 <= month <= 12 and birth[4:] != ("aa" if month <= 8 else "bb"):
            issue("registry_birth_period_mismatch", "DAT_NAROZ")
    admission_date = parse_date(attributes.get("ZAHDAT"))
    if (
        attributes.get("ROCNIK") == "1"
        and attributes.get("KOD_ZAH") == "A"
        and attributes.get("PRIZN_ST") == "3"
        and admission_date
        and admission_date >= date(2026, 9, 1)
    ):
        issue("registry_first_year_repeat_invalid", "PRIZN_ST")
    if attributes.get("KSTPR") == "3" and attributes.get("STPR") != "203":
        issue("registry_citizenship_mismatch", "STPR")
    if (
        "STITEK" in available
        and attributes.get("KSTPR") == "D"
        and not attributes.get("STITEK")
    ):
        issue("registry_visa_required", "STITEK")
    if attributes.get("STITEK") and not re.fullmatch(
        r"[0-9]{9}", attributes["STITEK"] or ""
    ):
        issue("registry_visa_invalid", "STITEK")
    municipality = attributes.get("OBECB")
    district = attributes.get("OKRESB")
    known = code_indexes()["RAUJ"].get(municipality or "")
    if known and known.get("district") not in {None, "", "999xxx", district}:
        issue("registry_municipality_district_mismatch", "OKRESB")
    if municipality == "999999" and not (
        district
        and district.startswith("999")
        and district[3:] in code_indexes()["RAST"]
    ):
        issue("registry_foreign_district_invalid", "OKRESB")
    for name in ("IZO", "CAST", "IZOZ"):
        value = attributes.get(name)
        if value and not re.fullmatch(r"[0-9]+", value):
            issue("registry_identifier_invalid", name)
    starts, ends = (
        parse_date(attributes.get("PLAT_ZAC")),
        parse_date(attributes.get("PLAT_KON")),
    )
    admission, termination = (
        parse_date(attributes.get("ZAHDAT")),
        parse_date(attributes.get("UKONDAT")),
    )
    reference = parse_date(attributes.get("RDAT"))
    if starts and reference and starts > reference:
        issue("registry_validity_after_reference", "PLAT_ZAC")
    if ends and (starts and ends < starts or reference and ends > reference):
        issue("registry_validity_invalid", "PLAT_KON")
    if admission and starts and admission > starts:
        issue("registry_admission_after_validity", "ZAHDAT")
    if termination and admission and termination < admission:
        issue("registry_termination_before_admission", "UKONDAT")
    if bool(attributes.get("UKONDAT")) != bool(attributes.get("KOD_UKON")):
        issue("registry_termination_pair_required", "KOD_UKON")
    if record_kind in {"3", "4", "9"} and not termination:
        issue("registry_termination_required", "UKONDAT")
    if record_kind == "4":
        required = {"KOD_ZK", "KOD_OPAK", "VYSLCELK", "ZKDAT", "SERIE_V", "CTISK_V"}
        for name in sorted(required & available):
            if not attributes.get(name):
                issue("registry_graduation_field_required", name)
    if attributes.get("KOD_ZMEN") not in {None, "", "0"} and not parse_date(
        attributes.get("ZMENDAT")
    ):
        issue("registry_change_date_required", "ZMENDAT")
    if attributes.get("IZOZ") and not (attributes["IZOZ"] or "").startswith(
        ("000000", "999999")
    ):
        issue("registry_origin_school_not_verified", "IZOZ", "warning")
    return issues


def serialize_xml(
    header: dict[str, Any],
    records: list[dict[str, Any]],
    created_at: datetime,
    *,
    fields: tuple[ReportField, ...] = FIELDS,
    version: str = PROFILE_VERSION,
) -> bytes:
    root = XmlWriter.Element("Vykaz", {"verze": version})
    for key, value in [
        ("Vygen", "bod"),
        ("autor", header["contact_name"]),
        ("telefon", header["contact_phone"]),
        ("e-mail", header["contact_email"]),
        ("soubor", header["filename"].removesuffix(".xml")),
        (
            "vytvoreno",
            created_at.astimezone(ZoneInfo("Europe/Prague")).strftime(
                "%d.%m.%Y %H:%M:%S"
            ),
        ),
    ]:
        XmlWriter.SubElement(root, key).text = value
    for record in records:
        element = XmlWriter.SubElement(root, "veta")
        for field in fields:
            value = record["attributes"].get(field.name)
            parsed = parse_date(value) if field.type == "date" else None
            XmlWriter.SubElement(element, field.name).text = (
                parsed.strftime("%d.%m.%Y") if parsed else value or None
            )
    content: bytes = XmlWriter.tostring(
        root, encoding="windows-1250", xml_declaration=True
    )
    return content


def file_sha256(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()
