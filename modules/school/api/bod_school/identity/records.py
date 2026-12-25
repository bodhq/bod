from datetime import date
from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, authorize, require
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow

from ..models import IdentityField
from ..parent_access import school_today
from ..registry.models import RegistryReportingRecord
from ..registry.report_access import ReportPermission
from ..registry.report_profile import PROFILE_ID, decrypt, encrypt
from .access import Rights
from .schemas import FieldName, IdentityValue, SchoolField, VerifiedValue


def seal(field: FieldName, data: IdentityValue) -> str:
    require(
        (field == "legal_name") == (data.kind == "legal_name"),
        "Údaj neodpovídá poli.",
        reason="identity_field_mismatch",
    )
    return encrypt(
        dict(
            kind=data.kind,
            value=data.value.get_secret_value().strip() if data.value else None,
        )
    )


def latest(
    repo: DomainRepository, student_id: UUID, field: FieldName
) -> list[dict[str, Any]]:
    if field != "national_id":
        return []
    rows = repo.rows(
        "registry_reporting_records", student_id=student_id, profile_id=PROFILE_ID
    )
    replaced = {r["previous_id"] for r in rows}
    return sorted((r for r in rows if r["id"] not in replaced), key=lambda r: r["id"])


def report_revision(rows: list[dict[str, Any]]) -> str:
    return digest([(r["id"], r["encrypted_attributes"]) for r in rows])


def drafts(
    repo: DomainRepository, rows: list[dict[str, Any]], today: date
) -> list[UUID]:
    candidates = {
        r["id"] for r in rows if not r["effective_to"] or r["effective_to"] >= today
    }
    if candidates:
        for snapshot in repo.rows(
            "registry_collection_snapshots", profile_id=PROFILE_ID
        ):
            for entry in decrypt(snapshot["encrypted_payload"])["records"]:
                candidates.discard(UUID(entry["record_id"]))
    return sorted(candidates)


def view(
    repo: DomainRepository,
    sid: UUID,
    field: FieldName,
    access: Rights | None = None,
    include_drafts: bool = True,
) -> SchoolField:
    today = school_today(repo)
    rows = latest(repo, sid, field)
    reports = report_revision(rows)
    existing = repo.rows("school_identity_fields", student_id=sid, field=field)
    record = existing[0] if existing else {}
    expired = bool(record.get("valid_until") and today >= record["valid_until"])
    conflict = False
    if rows and reports != record.get("reviewed_reports"):
        numbers = {decrypt(r["encrypted_attributes"]).get("RODC") or None for r in rows}
        if record:
            numbers.add(decrypt(record["encrypted_value"])["value"])
        conflict = len(numbers) > 1
    check = access is None or access.check
    data = (
        decrypt(record["encrypted_value"])
        if check and record and not expired and not conflict
        else {}
    )
    value = data.get("value")
    mask = None
    if value:
        mask = (
            "********" + value[-2:]
            if field == "national_id"
            else " ".join(x[0] + "***" for x in value.split())
        )
    result = SchoolField(
        field=field,
        revision=digest([sid, field, record.get("version"), reports, expired]),
        kind=data.get("kind"),
        masked_value=mask,
        source=record.get("source") if check else None,
        valid_from=record.get("valid_from") if check else None,
        valid_until=record.get("valid_until") if check else None,
        can_check=check,
        can_report=access is not None,
        can_propose=access.propose if access else False,
        verification_required=not record or conflict or expired,
        reason="report_conflict"
        if conflict
        else "expired"
        if expired
        else "verification_required"
        if not record
        else None,
        verified_by=record.get("verified_by"),
        verified_at=record.get("verified_at"),
        draft_ids=drafts(repo, rows, today)
        if access is None and include_drafts
        else [],
    )
    return result


def compare(expected: str, actual: str) -> None:
    if expected != actual:
        reject("stale_revision", "Údaj se změnil. Obnovte náhled.")


def write(
    current: DomainService,
    actor: AccessContext,
    sid: UUID,
    field: FieldName,
    expected: str,
    verified: VerifiedValue,
) -> SchoolField:
    repo = current.repo
    student = repo.one("registry_students", id=sid)
    authorize(
        student["person_id"] != actor.person_id, "Vlastní údaj musí ověřit jiná osoba."
    )
    state = view(repo, sid, field)
    compare(expected, state.revision)
    today = school_today(repo)
    if state.reason == "report_conflict" and not verified.differences_checked:
        reject("identity_report_conflict", "Škola musí ověřit rozdílné výkazové údaje.")
    require(
        verified.valid_until is None or today < verified.valid_until,
        "Neplatná doba platnosti.",
        reason="identity_interval_invalid",
    )
    encrypted = seal(field, verified.data)
    selected = set(verified.update_draft_ids)
    if selected:
        current.access.require(actor, "registry.manage")
        current.access.require(actor, ReportPermission.WRITE.for_actor(actor))
        if not selected.issubset(state.draft_ids):
            reject("identity_draft_unavailable", "Podklad již není rozpracovaný.")
        for row in latest(repo, sid, field):
            if row["id"] not in selected:
                continue
            attributes = decrypt(row["encrypted_attributes"])
            attributes["RODC"] = decrypt(encrypted)["value"]
            new = RegistryReportingRecord(
                **{
                    key: row[key]
                    for key in (
                        "record_id",
                        "student_id",
                        "institution_id",
                        "profile_id",
                        "school_part",
                        "effective_from",
                        "effective_to",
                    )
                },
                previous_id=row["id"],
                version=row["version"] + 1,
                source_reference="school.identity",
                correction_reason="Ověření údaje školou",
                created_by=actor.user.id,
                encrypted_attributes=encrypt(attributes),
            )
            repo.add(new)
            repo.flush()
            current.access.repo.audit(
                actor,
                "registry.reporting_record_corrected",
                "registry_reporting_records",
                str(new.id),
                after={"field": "RODC", "previous_id": str(row["id"])},
            )
    key = dict(student_id=sid, field=field)
    item = (
        repo.entity(IdentityField, key)
        if state.verified_by
        else IdentityField(student_id=sid, field=field)
    )
    item.version = uuid4()
    item.encrypted_value = encrypted
    item.source = verified.source
    item.verified_by = actor.user.id
    item.verified_at = utcnow()
    item.valid_from = today
    item.valid_until = verified.valid_until
    item.reviewed_reports = report_revision(latest(repo, sid, field))
    repo.add(item)
    repo.flush()
    current.access.repo.audit(
        actor,
        "school.identity_verified",
        "school_identity_fields",
        str(sid),
        after={"field": field, "decision": "verified"},
    )
    return view(repo, sid, field)
