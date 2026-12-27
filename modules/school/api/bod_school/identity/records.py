from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, authorize, require
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow

from ..models import IdentityField
from ..parent_access import school_today
from ..registry.archive import evidence_revision
from .access import Rights
from .schemas import FieldName, IdentityValue, SchoolField, VerifiedValue
from .values import decrypt, encrypt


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


def view(
    repo: DomainRepository,
    sid: UUID,
    field: FieldName,
    access: Rights | None = None,
) -> SchoolField:
    today = school_today(repo)
    existing = repo.rows("school_identity_fields", student_id=sid, field=field)
    record = existing[0] if existing else {}
    expired = bool(record.get("valid_until") and today >= record["valid_until"])
    evidence = evidence_revision(repo, sid) if field == "national_id" else None
    pending = not record or (
        evidence is not None and evidence != record.get("reviewed_reports")
    )
    check = access is None or access.check
    data = (
        decrypt(record["encrypted_value"])
        if check and not pending and not expired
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
        revision=digest([sid, field, record.get("version"), evidence, expired]),
        kind=data.get("kind"),
        masked_value=mask,
        source=record.get("source") if check else None,
        valid_from=record.get("valid_from") if check else None,
        valid_until=record.get("valid_until") if check else None,
        can_check=check,
        can_report=access is not None,
        can_propose=access.propose if access else False,
        verification_required=pending or expired,
        reason="expired" if expired else "verification_required" if pending else None,
        verified_by=record.get("verified_by"),
        verified_at=record.get("verified_at"),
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
    require(
        verified.valid_until is None or today < verified.valid_until,
        "Neplatná doba platnosti.",
        reason="identity_interval_invalid",
    )
    encrypted = seal(field, verified.data)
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
    item.reviewed_reports = (
        evidence_revision(repo, sid) if field == "national_id" else None
    ) or digest([])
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
