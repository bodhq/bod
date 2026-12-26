from datetime import datetime
from typing import Any

from bod_core.operations.service import digest
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from .report_profile import (
    FIELDS,
    PROFILE_VERSION,
    REFERENCE_DATE,
    ReportIssue,
    file_sha256,
    validate_record,
)
from .supplements import FileLayout, validate_supplement


def validate_xml(
    content: bytes,
    *,
    expected_school: tuple[str, str | None] | None = None,
    layout: FileLayout | None = None,
    expected_red_izo: str | None = None,
) -> dict[str, Any]:
    fields = layout.fields if layout else FIELDS
    issues: list[ReportIssue] = []
    malformed = False
    try:
        root = ElementTree.fromstring(
            content, forbid_dtd=True, forbid_entities=True, forbid_external=True
        )
    except DefusedXmlException:
        issues.append(ReportIssue(code="xml_dtd_forbidden"))
        malformed = True
    except (ElementTree.ParseError, ValueError, LookupError):
        issues.append(ReportIssue(code="xml_malformed"))
        malformed = True
    if not malformed:
        if root.tag != "Vykaz" or root.attrib != {
            "verze": layout.version if layout else PROFILE_VERSION
        }:
            issues.append(
                ReportIssue(code="registry_xml_profile_mismatch", field="verze")
            )
        header = {
            element.tag: element.text for element in root if element.tag != "veta"
        }
        allowed_header = {"Vygen", "autor", "telefon", "e-mail", "soubor", "vytvoreno"}
        header_elements = [element for element in root if element.tag != "veta"]
        if len(header_elements) != len(header):
            issues.append(ReportIssue(code="registry_xml_header_duplicate"))
        if any(len(element) or element.attrib for element in header_elements):
            issues.append(ReportIssue(code="registry_xml_header_nested"))
        if header.get("vytvoreno"):
            try:
                datetime.strptime(header["vytvoreno"] or "", "%d.%m.%Y %H:%M:%S")
            except ValueError:
                issues.append(
                    ReportIssue(
                        code="registry_xml_date_format_invalid", field="vytvoreno"
                    )
                )
        for name in sorted(allowed_header):
            if not (header.get(name) or "").strip():
                issues.append(
                    ReportIssue(code="registry_header_field_required", field=name)
                )
        for name in header.keys() - allowed_header:
            issues.append(
                ReportIssue(code="registry_header_field_unknown", field=str(name)[:100])
            )
        records = root.findall("veta")
        if not records:
            issues.append(ReportIssue(code="registry_collection_empty"))
        definitions = {field.name: field for field in fields}
        seen: set[str] = set()
        for index, record in enumerate(records):
            if record.attrib:
                issues.append(ReportIssue(code="registry_xml_record_attributes"))
            attributes: dict[str, str | None] = {}
            for field in record:
                if field.tag in attributes:
                    issues.append(
                        ReportIssue(
                            code="registry_xml_field_duplicate",
                            field=field.tag,
                            path=["records", str(index), field.tag],
                        )
                    )
                if field.tag not in definitions:
                    issues.append(
                        ReportIssue(
                            code="registry_field_unknown", field=str(field.tag)[:100]
                        )
                    )
                    continue
                if len(field) or field.attrib:
                    issues.append(
                        ReportIssue(code="registry_xml_field_nested", field=field.tag)
                    )
                value = field.text
                if value and definitions[field.tag].type == "date":
                    try:
                        value = datetime.strptime(value, "%d.%m.%Y").date().isoformat()
                    except ValueError:
                        issues.append(
                            ReportIssue(
                                code="registry_xml_date_format_invalid",
                                field=field.tag,
                                path=["records", str(index), field.tag],
                            )
                        )
                attributes[field.tag] = value
            for definition in fields:
                if definition.required and definition.name not in attributes:
                    issues.append(
                        ReportIssue(
                            code="registry_xml_field_missing",
                            field=definition.name,
                            path=["records", str(index), definition.name],
                        )
                    )
            # shodna veta neni dalsi studium ani oprava puvodniho zaznamu
            fingerprint = digest(attributes)
            if fingerprint in seen:
                issues.append(
                    ReportIssue(
                        code="registry_xml_record_duplicate",
                        path=["records", str(index)],
                    )
                )
            seen.add(fingerprint)
            if expected_school is not None:
                for key, expected in zip(("IZO", "CAST"), expected_school, strict=True):
                    if expected is None or attributes.get(key) != expected:
                        issues.append(
                            ReportIssue(
                                code="registry_xml_collection_mismatch",
                                field=key,
                                path=["records", str(index), key],
                            )
                        )
            if attributes.get("RDAT") != REFERENCE_DATE.isoformat():
                issues.append(
                    ReportIssue(
                        code="registry_profile_collection_unsupported", field="RDAT"
                    )
                )
            expected_name = (
                "S"
                + (attributes.get("IZO") or "")
                + "_"
                + (attributes.get("CAST") or "")
                + (layout.suffix if layout else "")
            )
            if header.get("soubor") != expected_name:
                issues.append(
                    ReportIssue(code="registry_xml_filename_mismatch", field="soubor")
                )
            if (
                layout
                and layout.version == "PO.026"
                and expected_red_izo is not None
                and attributes.get("RED_IZO") != expected_red_izo
            ):
                issues.append(
                    ReportIssue(
                        code="registry_xml_collection_mismatch",
                        field="RED_IZO",
                        path=["records", str(index), "RED_IZO"],
                    )
                )
            checks = (
                validate_supplement(layout, attributes)
                if layout
                else validate_record(attributes)
            )
            for issue in checks:
                issues.append(
                    issue.model_copy(
                        update={"path": ["records", str(index), *issue.path]}
                    )
                )
    return {
        "sha256": file_sha256(content),
        "well_formed": not malformed,
        "local_valid": not any(issue.severity == "error" for issue in issues),
        "profile_fields_checked": not malformed,
        "official_schema_checked": False,
        "issues": [issue.model_dump(mode="json") for issue in issues],
        "external_validation_performed": False,
        "sent_to_portal": False,
    }
