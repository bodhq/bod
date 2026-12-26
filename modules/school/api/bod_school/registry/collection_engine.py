from collections import defaultdict
from datetime import date
from typing import Any
from uuid import UUID

from bod_core.auth.mfa import cipher
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import require
from bod_core.operations.service import digest
from sqlalchemy import ColumnElement, or_, select

from .report_profile import (
    FIELDS,
    PROFILE_ID,
    REFERENCE_DATE,
    WINDOW_START,
    ReportIssue,
    bundle_revision,
    code_bundle,
    decrypt,
    parse_date,
    profile_revision,
    validate_record,
)
from .study_review import adjacent_records, study_codes, study_warnings
from .supplements import SupplementInput, prepare_supplements


def current_record_filter(
    repo: DomainRepository, institution_id: UUID
) -> ColumnElement[bool]:
    records = repo.table("registry_reporting_records")
    correction = records.alias("correction")
    # oprava muze presunout vetu do jine casti skoly nebo mimo obdobi sberu
    return (
        (records.c.institution_id == institution_id)
        & (records.c.profile_id == PROFILE_ID)
        & (records.c.effective_from <= REFERENCE_DATE)
        & or_(records.c.effective_to.is_(None), records.c.effective_to >= WINDOW_START)
        & ~select(correction.c.id)
        .where(correction.c.previous_id == records.c.id)
        .exists()
    )


def latest_records(
    repo: DomainRepository,
    institution_id: UUID,
    school_part: str,
    *,
    student_id: UUID | None = None,
) -> list[dict[str, Any]]:
    records = repo.table("registry_reporting_records")
    query = select(records).where(
        current_record_filter(repo, institution_id),
        records.c.school_part == school_part,
    )
    if student_id is not None:
        query = query.where(records.c.student_id == student_id)
    query = query.order_by(records.c.student_id, records.c.effective_from, records.c.id)
    return [dict(row) for row in repo.db.execute(query).mappings()]


def current_confirmations(
    repo: DomainRepository, institution_id: UUID
) -> dict[str, dict[str, Any]]:
    rows = repo.rows(
        "registry_profile_confirmations",
        institution_id=institution_id,
        profile_id=PROFILE_ID,
        profile_revision=profile_revision(),
    )
    return {
        row["role"]: row
        for row in sorted(rows, key=lambda row: (row["confirmed_at"], str(row["id"])))
    }


def official_versions(
    repo: DomainRepository, version_ids: list[str]
) -> tuple[list[dict[str, Any]], list[ReportIssue]]:
    versions = [
        repo.one("registry_code_list_versions", id=UUID(identity))
        for identity in version_ids
    ]
    verified = {
        row["version_id"]
        for row in repo.rows(
            "registry_official_code_lists",
            profile_id=PROFILE_ID,
            bundle_revision=bundle_revision(),
            source_sha256=code_bundle()["source_sha256"],
        )
    }
    names = [row["code_list"] for row in versions]
    issues = []
    required = {field.code_list for field in FIELDS if field.code_list}
    if len(names) != len(set(names)):
        issues.append(
            ReportIssue(
                code="registry_code_list_duplicate", field="code_list_version_ids"
            )
        )
    for name in sorted(required):
        rows = [row for row in versions if row["code_list"] == name]
        if not rows:
            issues.append(ReportIssue(code="registry_code_list_missing", field=name))
            continue
        row = rows[0]
        expected = [
            {"code": entry["code"], "label": entry["label"]}
            for entry in code_bundle()["lists"][name]["entries"]
        ]
        if (
            row["id"] not in verified
            or not row["valid_from"] <= REFERENCE_DATE < row["valid_to"]
            or row["entries"] != expected
        ):
            issues.append(ReportIssue(code="registry_code_list_unverified", field=name))
    return versions, issues


def generated_attributes(
    record: dict[str, Any], institution: dict[str, Any]
) -> dict[str, str | None]:
    attributes: dict[str, str | None] = (
        decrypt(record["encrypted_attributes"])
        if "encrypted_attributes" in record
        else record["attributes"]
    )
    return attributes | {
        "RDAT": REFERENCE_DATE.isoformat(),
        "IZO": institution["izo"],
        "CAST": record["school_part"],
        "PLAT_ZAC": record["effective_from"].isoformat(),
        "PLAT_KON": record["effective_to"].isoformat()
        if record["effective_to"] is not None
        and record["effective_to"] <= REFERENCE_DATE
        else None,
    }


def study_findings(
    history: list[dict[str, Any]],
    record: dict[str, Any],
    attributes: dict[str, str | None],
) -> list[ReportIssue]:
    findings: list[ReportIssue] = []
    admission: date | None = None
    codes: dict[str, str] = {}
    start = record["effective_from"]
    end = record["effective_to"] or REFERENCE_DATE
    for event in history:
        effective = event["effective_on"]
        if effective > end:
            break
        kind = event["event_type"]
        if kind not in {"started", "transfer_in", "field_changed", "form_changed"}:
            continue
        if effective > start:
            findings.append(
                ReportIssue(
                    code="registry_study_record_boundary_missing",
                    field="PLAT_KON",
                    context={
                        "event_id": str(event["id"]),
                        "effective_on": effective.isoformat(),
                    },
                )
            )
            break
        # novy nastup neprenasi kody z predchoziho studia
        if kind in {"started", "transfer_in"}:
            codes.clear()
            admission = effective
        elif admission is not None:
            admission = effective
        # zmena jednoho udaje zachova druhy z posledni platne udalosti
        codes.update(study_codes(event))

    if admission is None:
        findings.append(
            ReportIssue(code="registry_study_admission_missing", field="ZAHDAT")
        )
    elif parse_date(attributes.get("ZAHDAT")) != admission:
        findings.append(
            ReportIssue(code="registry_study_admission_mismatch", field="ZAHDAT")
        )
    for field, expected in codes.items():
        if attributes.get(field) != expected:
            findings.append(
                ReportIssue(code="registry_study_attribute_mismatch", field=field)
            )
    return findings


def calculate_snapshot(
    repo: DomainRepository,
    collection: dict[str, Any],
    supplements: SupplementInput | None = None,
) -> dict[str, Any]:
    require(
        collection.get("profile_id") == PROFILE_ID,
        "Sběr nemá podporovaný výkazový profil.",
        reason="registry_profile_unsupported",
    )
    cipher()
    institution = repo.one("registry_institutions", id=collection["institution_id"])
    organization = repo.one("registry_organizations", id=institution["organization_id"])
    issues: list[ReportIssue] = []
    if (
        collection["reference_date"] != REFERENCE_DATE
        or collection["collection_code"] != "M8"
    ):
        issues.append(
            ReportIssue(
                code="registry_profile_collection_unsupported", field="reference_date"
            )
        )
    if institution["kind"].casefold() not in {"ss", "secondary_school"}:
        issues.append(
            ReportIssue(code="registry_institution_kind_unsupported", field="kind")
        )
    for field in ("school_part", "contact_name", "contact_email", "contact_phone"):
        if not (collection.get(field) or "").strip():
            issues.append(
                ReportIssue(code="registry_header_field_required", field=field)
            )
        elif any(
            ord(char) < 32 or char in "\ufffe\uffff" for char in collection[field]
        ):
            issues.append(
                ReportIssue(code="registry_field_characters_invalid", field=field)
            )
    confirmations = current_confirmations(repo, institution["id"])
    for role in ("school", "expert"):
        if role not in confirmations:
            issues.append(
                ReportIssue(code="registry_profile_confirmation_required", field=role)
            )
    scope = confirmations.get("school", {}).get("supplementary_files")
    # Keep historical snapshots readable without treating old aggregate
    # attestations as evidence for either file in a new export.
    if "school" in confirmations and not scope:
        issues.append(
            ReportIssue(code="registry_supplementary_scope_required", field="coverage")
        )
    versions, code_issues = official_versions(repo, collection["code_list_version_ids"])
    issues.extend(code_issues)
    records = latest_records(
        repo, institution["id"], collection.get("school_part") or ""
    )
    require(
        len(records) <= 10000,
        "Sběr překročil podporovaný počet vět.",
        reason="registry_collection_record_limit",
    )
    students = {row["id"]: row for row in repo.rows("registry_students")}
    study = repo.table("registry_study_events")
    all_events = repo.rows("registry_study_events", institution_id=institution["id"])
    corrected_events = {
        row["corrects_event_id"] for row in all_events if row["corrects_event_id"]
    }
    events = [
        row
        for row in all_events
        if row["id"] not in corrected_events and row["effective_on"] <= REFERENCE_DATE
    ]
    by_student: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    known_institution = set(repo.db.scalars(select(study.c.student_id).distinct()))
    for event in events:
        by_student[event["student_id"]].append(event)
    for history in by_student.values():
        history.sort(
            key=lambda row: (row["effective_on"], row["recorded_at"], str(row["id"]))
        )
    report_students = {row["student_id"] for row in records}
    profile_records = repo.table("registry_reporting_records")
    assigned_other_parts = set(
        repo.db.scalars(
            select(profile_records.c.student_id)
            .distinct()
            .where(
                current_record_filter(repo, institution["id"]),
                profile_records.c.school_part != collection.get("school_part"),
            )
        )
    )
    evidence_students = report_students.copy()
    for identity, student in students.items():
        if identity not in known_institution:
            issues.append(
                ReportIssue(
                    code="registry_student_institution_unresolved",
                    student_id=str(identity),
                    person_id=str(student["person_id"]),
                    field="institution_id",
                )
            )
    for identity, history in by_student.items():
        activity = [
            row
            for row in history
            if row["event_type"]
            in {
                "started",
                "transfer_in",
                "resumed",
                "interrupted",
                "ended",
                "transfer_out",
            }
        ]
        required = bool(
            activity
            and (
                activity[-1]["event_type"] not in {"ended", "transfer_out"}
                or activity[-1]["effective_on"] >= WINDOW_START
            )
        )
        if (
            required
            and identity not in report_students
            and identity not in assigned_other_parts
        ):
            student = students[identity]
            evidence_students.add(identity)
            issues.append(
                ReportIssue(
                    code="registry_student_reporting_data_missing",
                    student_id=str(identity),
                    person_id=str(student["person_id"]),
                    field="attributes",
                )
            )
    prepared = []
    values: dict[UUID, dict[str, str | None]] = {}
    sequences: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    owners: dict[str, set[UUID]] = defaultdict(set)
    for record in records:
        student = students[record["student_id"]]
        attributes = generated_attributes(record, institution)
        findings = validate_record(attributes)
        history = by_student.get(student["id"], [])
        findings.extend(study_findings(history, record, attributes))
        sequence = sequences[student["id"]]
        previous = sequence[-1] if sequence else None
        study_evidence: dict[str, Any] = {}
        findings.extend(
            study_warnings(
                history,
                record,
                attributes,
                values[previous["id"]]
                if previous and adjacent_records(previous, record)
                else None,
                evidence=study_evidence,
            )
        )
        values[record["id"]] = attributes
        for finding in findings:
            issues.append(
                finding.model_copy(
                    update={
                        "student_id": str(student["id"]),
                        "person_id": str(student["person_id"]),
                        "record_id": str(record["id"]),
                        "path": ["records", str(record["id"]), *finding.path]
                        if finding.path
                        else [],
                    }
                )
            )
        national_id = attributes.get("RODC")
        if national_id:
            owners[national_id].add(student["id"])
        prepared.append(
            {
                "record_id": str(record["id"]),
                "record_revision": digest(record),
                "study_evidence": study_evidence,
                "student_id": str(student["id"]),
                "person_id": str(student["person_id"]),
                "student_name": student["first_name"] + " " + student["last_name"],
                "attributes": attributes,
            }
        )
        sequence.append(record)
    for identities in owners.values():
        if len(identities) > 1:
            for identity in identities:
                issues.append(
                    ReportIssue(
                        code="registry_national_id_duplicate",
                        student_id=str(identity),
                        field="RODC",
                    )
                )
    for identity, sequence in sequences.items():
        first = sequence[0]
        initial = values[first["id"]]
        admission = parse_date(initial.get("ZAHDAT"))
        if admission and first["effective_from"] > max(WINDOW_START, admission):
            issues.append(
                ReportIssue(
                    code="registry_record_history_incomplete",
                    student_id=str(identity),
                    record_id=str(first["id"]),
                    field="PLAT_ZAC",
                )
            )
        last = sequence[-1]
        current = values[last["id"]]
        if current.get("KOD_VETY") in {"1", "2"} and (
            last["effective_to"] is not None and last["effective_to"] < REFERENCE_DATE
        ):
            issues.append(
                ReportIssue(
                    code="registry_record_history_incomplete",
                    student_id=str(identity),
                    record_id=str(last["id"]),
                    field="PLAT_KON",
                )
            )
        history = by_student.get(identity, [])
        lifecycle = [
            event
            for event in history
            if event["event_type"]
            in {
                "started",
                "transfer_in",
                "resumed",
                "interrupted",
                "ended",
                "transfer_out",
            }
        ]
        if lifecycle:
            state = lifecycle[-1]
            expected = (
                {"2"}
                if state["event_type"] == "interrupted"
                else {"3", "4", "9"}
                if state["event_type"] in {"ended", "transfer_out"}
                else {"1"}
            )
            if current.get("KOD_VETY") not in expected:
                issues.append(
                    ReportIssue(
                        code="registry_study_state_mismatch",
                        student_id=str(identity),
                        record_id=str(last["id"]),
                        field="KOD_VETY",
                    )
                )
            if state["event_type"] in {"ended", "transfer_out"} and (
                parse_date(current.get("UKONDAT")) != state["effective_on"]
            ):
                issues.append(
                    ReportIssue(
                        code="registry_study_termination_mismatch",
                        student_id=str(identity),
                        record_id=str(last["id"]),
                        field="UKONDAT",
                    )
                )
        for previous, following in zip(sequence, sequence[1:], strict=False):
            if not adjacent_records(previous, following):
                issues.append(
                    ReportIssue(
                        code="registry_record_sequence_gap_or_overlap",
                        student_id=str(identity),
                        record_id=str(following["id"]),
                        field="PLAT_ZAC",
                    )
                )
        for record in sequence:
            boundary = date(2026, 9, 1)
            if (
                record["effective_from"] < boundary
                and (
                    record["effective_to"] is None or record["effective_to"] >= boundary
                )
                and values[record["id"]].get("KOD_VETY") == "1"
            ):
                issues.append(
                    ReportIssue(
                        code="registry_school_year_state_missing",
                        student_id=str(identity),
                        record_id=str(record["id"]),
                        field="PLAT_ZAC",
                    )
                )
    if not prepared:
        issues.append(ReportIssue(code="registry_collection_empty", field="records"))
    previous_snapshots = repo.rows(
        "registry_collection_snapshots", collection_id=collection["id"]
    )
    previous_id = (
        max(previous_snapshots, key=lambda row: row["number"])["id"]
        if previous_snapshots
        else None
    )
    payload = {
        "profile": {"id": PROFILE_ID, "revision": profile_revision()},
        "collection": collection,
        "institution": institution,
        "organization": organization,
        "records": prepared,
        "students": [
            students[identity] for identity in sorted(report_students, key=str)
        ],
        "study_events": sorted(
            [row for row in events if row["student_id"] in evidence_students],
            key=lambda row: str(row["id"]),
        ),
        "code_lists": [
            {"version": row, "source_sha256": code_bundle()["source_sha256"]}
            for row in versions
        ],
        "confirmations": confirmations,
        "previous_snapshot_id": previous_id,
        "reference_date": REFERENCE_DATE.isoformat(),
        "window_start": WINDOW_START.isoformat(),
    }
    from fastapi.encoders import jsonable_encoder

    if scope:
        extra = prepare_supplements(
            supplements or SupplementInput(),
            prepared,
            organization["red_izo"],
            scope,
            issues,
        )
        if extra:
            payload["supplements"] = extra
    elif supplements:
        issues.append(
            ReportIssue(code="registry_supplement_scope_required", field="supplements")
        )
    payload = jsonable_encoder(payload)
    by_student_id = {str(key): value for key, value in students.items()}
    for issue in issues:
        if (
            issue.student_id
            and issue.student_id in by_student_id
            and not issue.person_id
        ):
            issue.person_id = str(by_student_id[issue.student_id]["person_id"])
        if not issue.path and issue.field:
            issue.path = (
                ["records", issue.record_id, "attributes", issue.field]
                if issue.record_id
                else [issue.field]
            )
    serialized_issues = [
        issue.model_dump(mode="json")
        | {
            "item_id": digest(
                [
                    collection["id"],
                    issue.code,
                    issue.record_id,
                    issue.student_id,
                    issue.field,
                    issue.path,
                ]
            ),
            "correction_path": (
                f"/api/v1/registry/report-profiles/{PROFILE_ID}"
                f"/records/{issue.record_id}/guidance"
            )
            if issue.record_id
            else None,
        }
        for issue in sorted(
            issues,
            key=lambda item: (
                item.student_id or "",
                item.record_id or "",
                item.field or "",
                item.code,
            ),
        )
    ]
    return {
        "source_revision": digest({"payload": payload, "issues": serialized_issues}),
        "payload": payload,
        "issues": serialized_issues,
        "export_available": not any(issue.severity == "error" for issue in issues),
        "record_count": len(prepared),
        "student_count": len(report_students),
        "number": len(previous_snapshots) + 1,
    }


def student_field_status(repo: DomainRepository, student_id: UUID) -> dict[str, Any]:
    rows = repo.rows(
        "registry_reporting_records", student_id=student_id, profile_id=PROFILE_ID
    )
    superseded = {row["previous_id"] for row in rows if row["previous_id"]}
    rows = [
        row
        for row in rows
        if row["id"] not in superseded
        and row["effective_from"] <= REFERENCE_DATE
        and (row["effective_to"] is None or row["effective_to"] >= WINDOW_START)
    ]
    errors = 0
    for row in rows:
        institution = repo.one("registry_institutions", id=row["institution_id"])
        errors += sum(
            issue.severity == "error"
            for issue in validate_record(generated_attributes(row, institution))
        )
    return {
        "registration_complete": bool(rows) and errors == 0,
        "registration_scope": "ss_026_local_fields",
        "registration_profile_id": PROFILE_ID,
        "registration_reference_date": REFERENCE_DATE.isoformat(),
        "registration_error_count": errors if rows else None,
    }
