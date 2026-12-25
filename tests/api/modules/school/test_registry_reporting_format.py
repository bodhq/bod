import json
from datetime import UTC, datetime

from bod_school.registry.report_profile import (
    FIELDS,
    code_bundle,
    definition,
    serialize_xml,
    validate_record,
)
from bod_school.registry.xml_validation import validate_xml

from tests.api.factories.reporting import (
    FIXTURE,
    attributes,
)


def test_official_format_fixture_and_numeric_excel_codes():
    fixture = json.loads((FIXTURE / "input.json").read_text())
    values = attributes(
        RDAT="2026-09-30",
        IZO="123456789",
        CAST="01",
        PLAT_ZAC="2026-09-01",
        PLAT_KON=None,
    )
    content = serialize_xml(
        fixture["header"],
        [{"attributes": values}],
        datetime(2026, 9, 30, 10, tzinfo=UTC),
    )
    assert content == (FIXTURE / "expected.xml").read_bytes()
    assert b"windows-1250" in content
    assert validate_record(values) == []
    result = validate_xml(content)
    assert result["local_valid"] is True, result
    assert result["official_schema_checked"] is False
    assert result["external_validation_performed"] is False
    assert len(FIELDS) == 50
    lists = code_bundle()["lists"]
    assert len(lists) == 24
    assert {row["code"] for row in lists["RARO"]["entries"]} == set("12345678")
    assert all(
        ".0" not in row["code"] for value in lists.values() for row in value["entries"]
    )
    assert (
        definition()["structure_sha256"]
        == "2c6a4bbd4d9c1311ac236138eabafaefdf4b34266fbc4ed34e6c282386f57660"
    )


def test_xml_rejects_dtd_bad_codes_and_foreign_district_is_supported():
    assert validate_xml(b'<!DOCTYPE x [<!ENTITY x "a">]><x/>')["well_formed"] is False
    assert validate_xml(b"<broken>")["well_formed"] is False
    assert (
        validate_xml(b'<?xml version="1.0" encoding="missing"?><x/>')["well_formed"]
        is False
    )
    values = attributes(
        RDAT="2026-09-30",
        IZO="123456789",
        CAST="01",
        PLAT_ZAC="2026-09-01",
        PLAT_KON=None,
        OBECB="999999",
        OKRESB="999703",
    )
    assert validate_record(values) == []
    values["ROCNIK"] = "2"
    assert validate_record(values) == []
    values["POHLAVI"] = "9"
    assert any(
        issue.code == "registry_code_invalid" for issue in validate_record(values)
    )


def test_official_sequence_examples_allow_failed_exam_and_later_graduation():
    source = json.loads((FIXTURE / "official_sequences.json").read_text())
    assert (
        source["source_sha256"]
        == "a30461ef18ffff852e5b33521ced499f4e2a5ce66582fb3def1d36d184036e3a"
    )
    for example in source["examples"]:
        for row in example["records"]:
            incoming = row["attributes"]
            values = (
                attributes(
                    RDAT="2026-09-30",
                    IZO="123456789",
                    CAST="01",
                    DAT_NAROZ="2009aa"
                    if incoming["RODC"].startswith("09")
                    else "2008aa",
                    POHLAVI="2" if incoming["RODC"][2:4] == "52" else "1",
                    ZAHDAT="2024-09-01"
                    if example["name"] == "advancement_variant_2"
                    else "2022-09-01",
                    PLAT_KON=None,
                    TRIDA="4.A",
                )
                | incoming
            )
            findings = validate_record(values)
            assert findings == [], (example["name"], row["source_row"], findings)
