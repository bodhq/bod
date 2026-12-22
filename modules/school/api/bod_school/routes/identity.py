from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    LoginAttemptLimiterDep,
    SessionDep,
)
from bod_core.auth.mfa import verify_factor
from bod_core.auth.rate_limit import LoginRateLimitExceeded, LoginRateLimitUnavailable
from bod_core.config import settings
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.exceptions import AccountLockedException, LoginUnavailableException
from bod_core.operations.service import reject
from bod_core.security import verify_password
from bod_core.users.models import utcnow
from fastapi import Depends, Query, Request
from sqlalchemy import select

from ..identity import schemas as dto
from ..identity.access import (
    FIELDS,
    REVEAL,
    SELF,
    VERIFY,
    allowed,
    family_record,
    grant_active,
    rights,
    still_allowed,
)
from ..identity.records import view, write
from ..identity.service import change, command, expired, purge_expired, submit, summary
from ..models import IdentityAuthority, IdentityRequest
from ..parent_access import school_today
from ..registry.report_access import ReportPermission, check_record_history
from ..registry.report_profile import decrypt
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school", "school identity")


def secure_transport(request: Request) -> None:
    authorize(
        request.url.scheme == "https"
        or (
            not settings.cookie_secure
            and request.client is not None
            and request.client.host in {"127.0.0.1", "::1", "testclient"}
        ),
        "Identifikační údaje vyžadují HTTPS.",
    )


router.dependencies.append(Depends(secure_transport))


@router.get("/my-records", response_model=list[dto.MyRecord])
def my_records(actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        repo = current.repo
        people = (
            {fresh.person_id}
            if fresh.active_role_code == "student"
            else {
                row["student_id"]
                for row in repo.rows("parent_students", parent_id=fresh.person_id)
            }
        )
        return [
            dto.MyRecord.model_validate(student)
            for person in sorted(people)
            for student in repo.rows("registry_students", person_id=person)
            if any(
                rights(repo, student, f, fresh.person_id, fresh.active_role_code)
                for f in FIELDS
            )
        ]

    return current.transaction(actor, SELF, read)


@router.get("/my-records/{student_id}", response_model=list[dto.FieldRead])
def my_record(
    student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        repo = current.repo
        student = family_record(repo, student_id)
        result = [
            view(repo, student_id, f, access)
            for f in FIELDS
            if (
                access := rights(
                    repo, student, f, fresh.person_id, fresh.active_role_code
                )
            )
        ]
        if not result:
            allowed(repo, student, FIELDS[0], fresh)
        return result

    return current.transaction(actor, SELF, read)


@router.post(
    "/my-records/{student_id}/correction-requests", response_model=dto.CorrectionRead
)
def request_correction(
    student_id: UUID,
    payload: dto.SubmitCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, SELF, lambda fresh: submit(current, fresh, student_id, payload)
    )


@router.get(
    "/my-records/{student_id}/correction-requests",
    response_model=list[dto.CorrectionRead],
)
def own_requests(
    student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        repo = current.repo
        student = family_record(repo, student_id)
        visible = {
            f
            for f in FIELDS
            if rights(repo, student, f, fresh.person_id, fresh.active_role_code)
        }
        authorize(bool(visible), "Obraťte se na školu.")
        return [
            summary(current, item)
            for row in repo.rows(
                "school_identity_requests",
                student_id=student_id,
                applicant_id=fresh.user.id,
            )
            if row["field"] in visible
            and still_allowed(current, item := IdentityRequest(**row))
        ]

    return current.transaction(actor, SELF, read)


@router.post(
    "/my-correction-requests/{request_id}/respond", response_model=dto.CorrectionRead
)
def respond(
    request_id: UUID,
    payload: dto.RespondCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, SELF, lambda fresh: change(current, fresh, request_id, payload)
    )


@router.get("/correction-requests", response_model=list[dto.CorrectionRead])
def queue(
    actor: CurrentContextDep,
    session: SessionDep,
    status: dto.Status | None = None,
    student_id: UUID | None = None,
    field: dto.FieldName | None = None,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        purge_expired(session)
        table = current.repo.table("school_identity_requests")
        query = select(table)
        for key, value in dict(
            status=status, student_id=student_id, field=field
        ).items():
            if value is not None:
                query = query.where(table.c[key] == value)
        rows = session.execute(
            query.order_by(table.c.submitted_at, table.c.id).offset(offset).limit(limit)
        ).mappings()
        return [summary(current, IdentityRequest(**row)) for row in rows]

    return current.transaction(actor, VERIFY, read)


@router.post(
    "/correction-requests/{request_id}/decision", response_model=dto.CorrectionRead
)
def decide(
    request_id: UUID,
    payload: dto.DecideCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, VERIFY, lambda fresh: change(current, fresh, request_id, payload)
    )


@router.post("/identity-authorities/{grant_id}", response_model=dto.AuthorityRead)
def attest(
    grant_id: UUID,
    payload: dto.AuthorityCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> object:
        def apply() -> dto.AuthorityRead:
            repo = current.repo
            grant = repo.one("parent_access_grants", id=grant_id)
            today = school_today(repo)
            authorize(
                fresh.person_id not in {grant["parent_id"], grant["student_id"]},
                "Pověření musí ověřit jiná osoba.",
            )
            require(
                grant_active(repo, grant, today)
                and (grant["relationship"] == "legal_guardian")
                == (payload.evidence == "legal_guardianship"),
                "Nesouhlasí podklad zastoupení.",
                reason="identity_authority_invalid",
            )
            key = dict(grant_id=grant_id, field=payload.field)
            item = (
                repo.entity(IdentityAuthority, key)
                if repo.rows("school_identity_authorities", **key)
                else IdentityAuthority(grant_id=grant_id, field=payload.field)
            )
            item.verified_by = fresh.user.id
            item.verified_at = utcnow()
            item.valid_until = payload.valid_until
            item.can_propose = payload.can_propose
            item.version = uuid4()
            repo.add(item)
            repo.flush()
            current.access.repo.audit(
                fresh,
                "school.identity_authority",
                "school_identity_authorities",
                str(grant_id),
                after=dict(
                    field=item.field,
                    decision=payload.evidence,
                    valid_until=str(item.valid_until),
                    can_propose=item.can_propose,
                ),
            )
            return dto.AuthorityRead.model_validate(item)

        return command(current, fresh, payload, "attest", grant_id, apply)

    return current.transaction(actor, VERIFY, action)


@router.get("/identity-records/{student_id}/{field}", response_model=dto.SchoolField)
def school_record(
    student_id: UUID,
    field: dto.FieldName,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        current.repo.one("registry_students", id=student_id)
        return view(current.repo, student_id, field)

    return current.transaction(actor, VERIFY, read)


@router.put("/identity-records/{student_id}/{field}", response_model=dto.SchoolField)
def verify_record(
    student_id: UUID,
    field: dto.FieldName,
    payload: dto.VerifyField,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor,
        VERIFY,
        lambda fresh: command(
            current,
            fresh,
            payload,
            "verify",
            [student_id, field],
            lambda: write(
                current,
                fresh,
                student_id,
                field,
                payload.expected_revision,
                payload.verified,
            ),
        ),
    )


@router.post(
    "/identity-records/{student_id}/{field}/reveal", response_model=dto.RevealedValue
)
def reveal(
    student_id: UUID,
    field: dto.FieldName,
    payload: dto.RevealIdentity,
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
    limiter: LoginAttemptLimiterDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        current.access.require(fresh, REVEAL)
        ip = request.client.host if request.client else "unknown"
        name = fresh.user.username
        try:
            limiter.assert_allowed(name, ip)
            verified = verify_password(
                payload.password.get_secret_value(), fresh.user.hashed_password
            ) and verify_factor(
                session,
                fresh.user.id,
                payload.otp.get_secret_value() if payload.otp else None,
                None,
            )
            if not verified and limiter.record_failed_attempt(name, ip):
                raise AccountLockedException()
            authorize(verified, "Opětovné ověření selhalo.")
        except LoginRateLimitExceeded as error:
            raise AccountLockedException() from error
        except LoginRateLimitUnavailable as error:
            raise LoginUnavailableException() from error
        if payload.report_id:
            current.access.require(fresh, "registry.manage")
            current.access.require(fresh, ReportPermission.READ.for_actor(fresh))
            row = current.repo.one("registry_reporting_records", id=payload.report_id)
            authorize(
                field == "national_id"
                and row["student_id"] == student_id
                and not payload.proposal_id,
                "Výkazový údaj není dostupný.",
            )
            check_record_history(current, fresh, row)
            value = decrypt(row["encrypted_attributes"]).get("RODC")
            result = {"kind": "report", "value": value}
        elif payload.proposal_id:
            item = current.repo.entity(IdentityRequest, {"id": payload.proposal_id})
            authorize(
                item.student_id == student_id
                and item.field == field
                and not expired(item)
                and still_allowed(current, item),
                "Návrh není dostupný.",
            )
            if not item.encrypted_proposal:
                reject("identity_no_proposal", "Žádost neobsahuje návrh.")
            result = decrypt(item.encrypted_proposal) if item.encrypted_proposal else {}
        else:
            if view(
                current.repo, student_id, field, include_drafts=False
            ).verification_required:
                reject("identity_verification_required", "Údaj vyžaduje ověření.")
            encrypted = current.repo.one(
                "school_identity_fields", student_id=student_id, field=field
            )["encrypted_value"]
            result = decrypt(encrypted)
        current.access.repo.audit(
            fresh,
            "school.identity_revealed",
            "school_identity_fields",
            str(student_id),
            after=dict(
                field=field,
                proposal_id=payload.proposal_id,
                report_id=payload.report_id,
            ),
            operation="created",
        )
        return result

    return current.transaction(actor, VERIFY, read)
