import hmac
from collections.abc import Callable
from datetime import timedelta
from typing import Any, cast
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, authorize, instant, require
from bod_core.notifications.service import emit
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, execute, reject
from bod_core.users.models import utcnow
from sqlalchemy import update
from sqlmodel import Session

from ..models import IdentityRequest
from .access import allowed, family_record, still_allowed
from .records import compare, seal, view, write
from .schemas import (
    CorrectionRead,
    DecideCorrection,
    FieldName,
    Reason,
    RespondCorrection,
    Status,
    SubmitCorrection,
)

OPEN = ("submitted", "needs_information")
EVENT = "school.correction_updated"


def notification_types() -> set[str]:
    return {EVENT}


def notification_authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] != EVENT:
        return None
    return bool(
        repo.rows(
            "school_identity_requests",
            id=UUID(event["source_id"]),
            applicant_id=actor.user.id,
            applicant_person_id=actor.person_id,
        )
    )


def purge_expired(db: Session) -> None:
    repo = DomainRepository(db)
    repo.lock_school(shared=False)
    table = repo.table("school_identity_requests")
    db.execute(
        update(table)
        .where(table.c.expires_at <= utcnow(), table.c.status.in_(OPEN))
        .values(status="expired", reason="expired", encrypted_proposal=None)
    )


def command(
    current: DomainService,
    actor: AccessContext,
    payload: IdempotentCommand,
    operation: str,
    target: Any,
    fn: Callable[[], Any],
) -> dict[str, Any]:
    # otisk prikazu nesmi umoznit hadani kratkych osobnich udaju
    value = getattr(payload, "proposal", None)
    if verified := getattr(payload, "verified", None):
        value = verified.data
    if value and value.value:
        key = settings.credential_encryption_key
        if key is None:
            reject("identity_key_missing", "Šifrování není dostupné.")
        assert key is not None
        target = [
            target,
            hmac.digest(
                key.get_secret_value().encode(),
                payload.command_id.bytes + value.value.get_secret_value().encode(),
                "sha256",
            ).hex(),
        ]
    return execute(
        current.repo,
        actor,
        payload,
        "school.identity_" + operation,
        target,
        lambda: fn().model_dump(mode="json"),
    )


def expired(item: IdentityRequest) -> bool:
    return item.status in OPEN and instant(item.expires_at) <= utcnow()


def summary(current: DomainService, item: IdentityRequest) -> CorrectionRead:
    past = expired(item)
    return CorrectionRead(
        id=item.id,
        student_id=item.student_id,
        field=cast(FieldName, item.field),
        status="expired" if past else cast(Status, item.status),
        reason="expired" if past else cast(Reason | None, item.reason),
        submitted_at=item.submitted_at,
        expires_at=item.expires_at,
        revision=digest(item.version),
        record_revision=item.record_revision,
        has_proposal=bool(item.encrypted_proposal and not past),
        authority_valid=still_allowed(current, item),
    )


def save(
    current: DomainService,
    actor: AccessContext,
    item: IdentityRequest,
    decision: str,
    notify: bool = False,
) -> CorrectionRead:
    item.version = uuid4()
    if item.status not in OPEN:
        item.encrypted_proposal = None
    current.repo.add(item)
    current.repo.flush()
    current.access.repo.audit(
        actor,
        "school.identity_request_decided"
        if notify
        else "school.identity_request_changed",
        "school_identity_requests",
        str(item.id),
        after=dict(field=item.field, decision=decision, reason=item.reason),
    )
    if notify:
        emit(
            current.repo,
            key=f"{EVENT}:{item.version}",
            event_type=EVENT,
            source_type="school_identity_requests",
            source_id=str(item.id),
            parameters={},
            recipients={item.applicant_id},
        )
    return summary(current, item)


def submit(
    current: DomainService, actor: AccessContext, sid: UUID, payload: SubmitCorrection
) -> dict[str, Any]:
    repo = current.repo
    access = allowed(repo, family_record(repo, sid), payload.field, actor)
    authorize(not payload.proposal or access.propose, "Návrh hodnoty není povolen.")

    def apply() -> CorrectionRead:
        state = view(repo, sid, payload.field, access)
        compare(payload.expected_revision, state.revision)
        now = utcnow()
        item = IdentityRequest(
            student_id=sid,
            field=payload.field,
            applicant_id=actor.user.id,
            applicant_person_id=actor.person_id,
            authority_version=access.version,
            record_revision=state.revision,
            status="submitted",
            submitted_at=now,
            expires_at=now + timedelta(days=30),
            encrypted_proposal=seal(payload.field, payload.proposal)
            if payload.proposal
            else None,
        )
        return save(current, actor, item, "submit")

    return command(current, actor, payload, "submit", sid, apply)


def check_open(item: IdentityRequest, expected: str) -> None:
    compare(expected, digest(item.version))
    if expired(item) or item.status not in OPEN:
        reject("identity_request_closed", "Žádost je uzavřená.")


def change(
    current: DomainService,
    actor: AccessContext,
    rid: UUID,
    payload: RespondCorrection | DecideCorrection,
) -> dict[str, Any]:
    item = current.repo.entity(IdentityRequest, {"id": rid})
    own = isinstance(payload, RespondCorrection)
    if own:
        authorize(
            item.applicant_id == actor.user.id
            and actor.active_role_code
            == ("parent" if item.authority_version else "student")
            and item.applicant_person_id == actor.person_id
            and still_allowed(current, item),
            "Žádost není dostupná.",
        )
    else:
        authorize(
            item.applicant_id != actor.user.id
            and item.applicant_person_id != actor.person_id,
            "Rozhodnutí vyžaduje jinou osobu.",
        )

    def apply() -> CorrectionRead:
        check_open(item, payload.expected_revision)
        if isinstance(payload, RespondCorrection):
            if payload.action == "withdraw":
                require(payload.proposal is None, "Stažení nepřijímá návrh.")
                item.status = item.reason = "withdrawn"
            else:
                if item.status != "needs_information":
                    reject(
                        "identity_supplement_not_requested", "Škola nežádá doplnění."
                    )
                student = current.repo.one("registry_students", id=item.student_id)
                access = allowed(
                    current.repo, student, cast(FieldName, item.field), actor
                )
                authorize(
                    not payload.proposal or access.propose,
                    "Návrh hodnoty není povolen.",
                )
                item.encrypted_proposal = (
                    seal(cast(FieldName, item.field), payload.proposal)
                    if payload.proposal
                    else None
                )
                item.status = "submitted"
                item.reason = None
        else:
            valid = still_allowed(current, item)
            if not valid and (
                payload.action != "reject" or payload.reason != "authority_changed"
            ):
                reject("identity_authority_changed", "Oprávnění žadatele se změnilo.")
            reasons = {
                "approve": {"verified"},
                "reject": {
                    "incorrect_proposal",
                    "already_correct",
                    "authority_changed",
                },
                "needs_information": {"document_required", "visit_school"},
            }
            require(
                payload.reason in reasons[payload.action]
                and (payload.verified is not None) == (payload.action == "approve"),
                "Rozhodnutí vyžaduje odpovídající důvod a při schválení ověřený údaj.",
                reason="identity_decision_invalid",
            )
            if payload.verified:
                write(
                    current,
                    actor,
                    item.student_id,
                    cast(FieldName, item.field),
                    item.record_revision,
                    payload.verified,
                )
                item.status = "approved"
            else:
                item.status = (
                    "rejected" if payload.action == "reject" else "needs_information"
                )
            item.reason = payload.reason
        return save(current, actor, item, payload.action, not own)

    return command(current, actor, payload, "respond" if own else "decide", rid, apply)
