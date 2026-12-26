import hashlib
import hmac
import json
from datetime import date, timedelta
from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.config import settings
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision, service
from bod_core.operations.service import execute, reject
from fastapi import Query
from sqlalchemy import select

from ..models import (
    RegistryCodeListVersion,
    RegistryExpertAssignment,
    RegistryOfficialCodeList,
    RegistryProfileConfirmation,
    RegistryReportingRecord,
)
from ..report_access import ReportPermission, check_record_history, profile_permission
from ..report_profile import (
    REFERENCE_DATE,
    bundle_revision,
    code_bundle,
    decrypt,
    definition,
    encrypt,
    profile_revision,
)
from ..reporting_profiles import (
    AssignExpert,
    ConfirmProfile,
    ExpertAssignmentRead,
    FieldGuidance,
    GuidanceRequest,
    ImportedCodeList,
    ImportOfficialCodes,
    InstitutionChoice,
    PrivateRecordCommand,
    ProfileConfirmationRead,
    ReportAccessRead,
    ReportingRecordCreate,
    ReportingRecordRead,
    ReportProfileRead,
    record_view,
    require_assignment,
    require_profile,
)

router = domain_router("/registry/report-profiles", "registry reporting profiles")


@router.get("/access", response_model=ReportAccessRead)
def report_access(actor: CurrentContextDep) -> ReportAccessRead:
    # prehled slouzi jen pro navigaci, kazda operace znovu overuje sve pravo
    return ReportAccessRead(
        read=ReportPermission.READ.allowed(actor),
        write=ReportPermission.WRITE.allowed(actor),
        approve=ReportPermission.APPROVE.allowed(actor),
        export=ReportPermission.EXPORT.allowed(actor),
        history=ReportPermission.HISTORY.allowed(actor),
    )


@router.get("", response_model=list[ReportProfileRead])
def list_profiles(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        profile_permission(actor),
    )
    return current.transaction(
        actor,
        profile_permission(actor),
        lambda fresh: [
            definition()
            | {
                "revision": profile_revision(),
                "fields": [
                    field | {"label_key": "registry.fields." + field["name"]}
                    for field in definition()["fields"]
                ],
            }
        ],
    )


@router.post(
    "/{profile_id}/code-lists/import",
    response_model=list[ImportedCodeList],
    status_code=201,
)
def import_codes(
    profile_id: str,
    payload: ImportOfficialCodes,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.WRITE.for_actor(actor)
    current = service(
        session,
        "registry_code_list_versions",
        RegistryCodeListVersion,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_profile(profile_id)

        def apply() -> dict[str, Any]:
            if payload.expected_bundle_revision != bundle_revision():
                reject("stale_revision", "Ověřený balík číselníků se změnil.")
            imported = current.repo.rows(
                "registry_official_code_lists",
                profile_id=profile_id,
                bundle_revision=bundle_revision(),
            )
            existing = {row["version_id"] for row in imported}
            output = []
            for name, content in sorted(code_bundle()["lists"].items()):
                rows = [
                    row
                    for row in current.repo.rows(
                        "registry_code_list_versions", code_list=name
                    )
                    if row["id"] in existing
                ]
                if rows:
                    row = rows[0]
                else:
                    version = RegistryCodeListVersion(
                        code_list=name,
                        version_label="SS.026/2026-09-30/" + bundle_revision()[:12],
                        source_reference=code_bundle()["source_url"] + "#" + name,
                        valid_from=REFERENCE_DATE,
                        valid_to=REFERENCE_DATE + timedelta(days=1),
                        entries=[
                            {"code": item["code"], "label": item["label"]}
                            for item in content["entries"]
                        ],
                        created_by=fresh.user.id,
                    )
                    current.repo.add(version)
                    current.repo.flush()
                    current.repo.add(
                        RegistryOfficialCodeList(
                            version_id=version.id,
                            profile_id=profile_id,
                            bundle_revision=bundle_revision(),
                            source_sha256=code_bundle()["source_sha256"],
                            imported_by=fresh.user.id,
                        )
                    )
                    current.repo.flush()
                    row = version.model_dump()
                output.append(
                    ImportedCodeList(
                        id=row["id"],
                        code_list=name,
                        entry_count=len(row["entries"]),
                        revision=record_revision(row),
                    ).model_dump(mode="json")
                )
            current.access.repo.audit(
                fresh,
                "registry.official_code_lists_imported",
                "registry_official_code_lists",
                profile_id,
                after={
                    "bundle_revision": bundle_revision(),
                    "versions": [row["id"] for row in output],
                },
            )
            return {"items": output}

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.official_code_import",
            profile_id,
            apply,
        )

    result = current.transaction(actor, permission, action)
    return result["items"]


@router.post(
    "/{profile_id}/confirmations",
    response_model=ProfileConfirmationRead,
    status_code=201,
)
def confirm_profile(
    profile_id: str,
    payload: ConfirmProfile,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = (
        ReportPermission.APPROVE.for_actor(actor)
        if payload.role == "school"
        else "registry.profile.approve"
    )
    current = service(
        session,
        "registry_profile_confirmations",
        RegistryProfileConfirmation,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_profile(profile_id)
        if payload.role == "expert":
            require_assignment(current.repo, fresh, payload.institution_id)

        def apply() -> dict[str, Any]:
            current.repo.one("registry_institutions", id=payload.institution_id)
            if payload.expected_profile_revision != profile_revision():
                reject("stale_revision", "Výkazový profil se změnil.")
            require(
                (payload.role == "school")
                == (payload.primary_file_only_applicable is not None),
                "Škola musí výslovně určit použitelnost "
                "samostatného základního souboru.",
                reason="registry_profile_scope_confirmation_required",
            )
            scope = payload.supplementary_files
            if scope is not None:
                require(
                    payload.role == "school"
                    and payload.primary_file_only_applicable
                    == (not (scope.ssa_026.required or scope.po_026.required)),
                    "Rozhodnutí o přílohách musí odpovídat potvrzení školy.",
                    reason="registry_supplementary_scope_conflict",
                )
            elif payload.role == "school" and payload.primary_file_only_applicable:
                # A legacy aggregate confirmation must not override a school's
                # explicit per-file decision for this profile revision.
                require(
                    not any(
                        item["supplementary_files"] is not None
                        for item in current.repo.rows(
                            "registry_profile_confirmations",
                            institution_id=payload.institution_id,
                            profile_id=profile_id,
                            profile_revision=profile_revision(),
                            role="school",
                        )
                    ),
                    "Potvrďte samostatně rozsah obou příloh.",
                    reason="registry_supplementary_scope_required",
                )
            entity = RegistryProfileConfirmation(
                supplementary_files=scope.model_dump() if scope else None,
                institution_id=payload.institution_id,
                profile_id=profile_id,
                profile_revision=profile_revision(),
                role=payload.role,
                primary_file_only_applicable=payload.primary_file_only_applicable,
                evidence_reference=payload.evidence_reference,
                confirmed_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.profile_scope_confirmed",
                "registry_profile_confirmations",
                str(entity.id),
                after=entity.model_dump(
                    mode="json",
                    include={
                        "institution_id",
                        "profile_id",
                        "profile_revision",
                        "role",
                        "primary_file_only_applicable",
                    },
                ),
            )
            return {"id": str(entity.id)}

        result = execute(
            current.repo,
            fresh,
            payload,
            "registry.profile_confirmation",
            profile_id,
            apply,
        )
        return current.repo.one("registry_profile_confirmations", id=UUID(result["id"]))

    return current.transaction(actor, permission, action)


@router.get("/{profile_id}/confirmations", response_model=list[ProfileConfirmationRead])
def list_confirmations(
    profile_id: str,
    institution_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = profile_permission(actor, history=True)
    current = service(
        session,
        "registry_profile_confirmations",
        RegistryProfileConfirmation,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        require_profile(profile_id)
        if permission == "registry.profile.approve":
            require_assignment(current.repo, fresh, institution_id)
        current.repo.one("registry_institutions", id=institution_id)
        table = current.repo.table("registry_profile_confirmations")
        return [
            dict(row)
            for row in current.repo.db.execute(
                select(table)
                .where(
                    table.c.profile_id == profile_id,
                    table.c.institution_id == institution_id,
                )
                .order_by(table.c.confirmed_at.desc(), table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, permission, read)


@router.post(
    "/{profile_id}/records", response_model=ReportingRecordRead, status_code=201
)
def create_record(
    profile_id: str,
    payload: ReportingRecordCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.WRITE.for_actor(actor)
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_profile(profile_id)
        from bod_core.auth.mfa import cipher

        cipher()
        assert settings.credential_encryption_key is not None
        signature = hmac.new(
            settings.credential_encryption_key.get_secret_value().encode(),
            json.dumps(
                payload.model_dump(mode="json"), sort_keys=True, separators=(",", ":")
            ).encode(),
            hashlib.sha256,
        ).hexdigest()
        private_command = PrivateRecordCommand(
            command_id=payload.command_id, content_signature=signature
        )

        def apply() -> dict[str, Any]:
            current.repo.one("registry_students", id=payload.student_id)
            current.repo.one("registry_institutions", id=payload.institution_id)
            require(
                payload.effective_to is None
                or payload.effective_from <= payload.effective_to,
                "Neplatná účinnost výkazové věty.",
                reason="registry_record_interval_invalid",
            )
            correcting = payload.previous_id is not None
            require(
                correcting
                == (payload.expected_previous_revision is not None)
                == (payload.correction_reason is not None),
                "Oprava vyžaduje předchozí verzi, revizi a odůvodnění.",
                reason="registry_record_correction_invalid",
            )
            previous = (
                current.repo.one("registry_reporting_records", id=payload.previous_id)
                if correcting
                else None
            )
            if previous:
                require(
                    previous["student_id"] == payload.student_id
                    and previous["institution_id"] == payload.institution_id
                    and previous["profile_id"] == profile_id,
                    "Oprava nesmí změnit osobu, instituci ani profil.",
                    reason="registry_record_scope_changed",
                )
                if record_revision(previous) != payload.expected_previous_revision:
                    reject("stale_revision", "Výkazová věta se změnila.")
                require(
                    not current.repo.rows(
                        "registry_reporting_records", previous_id=previous["id"]
                    ),
                    "Opravuj poslední verzi výkazové věty.",
                    reason="registry_record_not_latest",
                )
            attributes = dict(payload.attributes)
            if previous and attributes.get("RODC") is None:
                attributes["RODC"] = decrypt(previous["encrypted_attributes"]).get(
                    "RODC"
                )
            entity = RegistryReportingRecord(
                **payload.model_dump(
                    exclude={"command_id", "attributes", "expected_previous_revision"}
                ),
                record_id=previous["record_id"] if previous else uuid4(),
                version=previous["version"] + 1 if previous else 1,
                profile_id=profile_id,
                encrypted_attributes=encrypt(attributes),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            result = ReportingRecordRead.model_validate(
                record_view(current.repo, entity.model_dump())
            ).model_dump(mode="json")
            current.access.repo.audit(
                fresh,
                "registry.reporting_record_corrected"
                if correcting
                else "registry.reporting_record_created",
                "registry_reporting_records",
                str(entity.id),
                after={
                    key: result[key]
                    for key in (
                        "student_id",
                        "institution_id",
                        "profile_id",
                        "revision",
                        "previous_id",
                    )
                },
            )
            return result

        return execute(
            current.repo,
            fresh,
            private_command,
            "registry.reporting_record",
            profile_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("/{profile_id}/records/{record_id}", response_model=ReportingRecordRead)
def read_record(
    profile_id: str, record_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        require_profile(profile_id)
        row = current.repo.one("registry_reporting_records", id=record_id)
        require(
            row["profile_id"] == profile_id,
            "Věta patří jinému profilu.",
            reason="registry_record_profile_mismatch",
        )
        check_record_history(current, fresh, row)
        return record_view(current.repo, row, include_attributes=True)

    return current.transaction(actor, permission, read)


@router.get("/{profile_id}/records", response_model=list[ReportingRecordRead])
def list_records(
    profile_id: str,
    actor: CurrentContextDep,
    session: SessionDep,
    institution_id: UUID,
    student_id: UUID | None = None,
    latest_only: bool = True,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        require_profile(profile_id)
        table = current.repo.table("registry_reporting_records")
        query = select(table).where(
            table.c.profile_id == profile_id, table.c.institution_id == institution_id
        )
        if student_id is not None:
            query = query.where(table.c.student_id == student_id)
        if not latest_only:
            current.access.require(fresh, ReportPermission.HISTORY.for_actor(fresh))
        if latest_only:
            correction = table.alias("correction")
            query = query.where(
                ~select(correction.c.id)
                .where(correction.c.previous_id == table.c.id)
                .exists()
            )
        return [
            record_view(current.repo, dict(row), include_attributes=True)
            for row in current.repo.db.execute(
                query.order_by(table.c.effective_from, table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, permission, read)


@router.get(
    "/{profile_id}/records/{record_id}/guidance", response_model=list[FieldGuidance]
)
def guidance(
    profile_id: str, record_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return field_guidance(profile_id, record_id, None, actor, session)


@router.post(
    "/{profile_id}/records/guidance-preview", response_model=list[FieldGuidance]
)
def preview_guidance(
    profile_id: str,
    payload: GuidanceRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return field_guidance(profile_id, None, payload, actor, session)


def field_guidance(
    profile_id: str,
    record_id: UUID | None,
    payload: GuidanceRequest | None,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from ..collection_engine import generated_attributes, latest_records, study_findings
    from ..report_profile import FIELDS, validate_record
    from ..study_review import adjacent_records, study_codes, study_warnings

    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        permission,
    )
    repo = current.repo

    def read(fresh: AccessContext) -> list[FieldGuidance]:
        require_profile(profile_id)
        if payload is not None:
            require(
                payload.effective_to is None
                or payload.effective_from <= payload.effective_to,
                "Neplatná účinnost výkazové věty.",
                reason="registry_record_interval_invalid",
            )
            row = payload.model_dump()
        else:
            row = repo.one("registry_reporting_records", id=record_id)
            check_record_history(current, fresh, row)
            require(
                row["profile_id"] == profile_id,
                "Výkazová věta patří jinému profilu.",
                reason="registry_record_profile_mismatch",
            )
        student = repo.one("registry_students", id=row["student_id"])
        institution = repo.one("registry_institutions", id=row["institution_id"])
        attributes = generated_attributes(row, institution)
        events = repo.rows("registry_study_events", student_id=row["student_id"])
        replaced = {event["corrects_event_id"] for event in events}
        history = sorted(
            [
                event
                for event in events
                if event["id"] not in replaced
                and event["institution_id"] == institution["id"]
                and event["effective_on"] <= REFERENCE_DATE
            ],
            key=lambda event: (
                event["effective_on"],
                event["recorded_at"],
                event["id"],
            ),
        )
        start = row["effective_from"]
        end = row["effective_to"]
        suggestions: dict[str, tuple[str, UUID, str, date, date | None]] = {}
        for event in history:
            day = event["effective_on"]
            if day > start:
                break
            if event["event_type"] not in {
                "started",
                "transfer_in",
                "field_changed",
                "form_changed",
            }:
                continue
            if event["event_type"] in {"started", "transfer_in"}:
                suggestions.clear()
            values = {"ZAHDAT": day.isoformat(), **study_codes(event)}
            for field, value in values.items():
                suggestions[field] = (
                    "registry_study_events",
                    event["id"],
                    value,
                    day,
                    end,
                )
        enrollments = [
            item
            for item in repo.rows("class_enrollments", student_id=student["person_id"])
            if item["valid_from"] <= start
            and (item["valid_to"] is None or start < item["valid_to"])
        ]
        if len(enrollments) == 1:
            enrollment = enrollments[0]
            cls = repo.one("classes", id=enrollment["class_id"])
            suggestions["TRIDA"] = (
                "classes",
                cls["id"],
                cls["name"],
                enrollment["valid_from"],
                enrollment["valid_to"] - timedelta(days=1)
                if enrollment["valid_to"]
                else None,
            )
        issues = validate_record(attributes) + study_findings(history, row, attributes)
        preceding = [
            item
            for item in latest_records(
                repo,
                row["institution_id"],
                row["school_part"],
                student_id=row["student_id"],
            )
            if adjacent_records(item, row)
        ]
        previous = (
            decrypt(preceding[0]["encrypted_attributes"])
            if len(preceding) == 1
            else None
        )
        evidence: dict[str, Any] = {}
        warnings = study_warnings(history, row, attributes, previous, evidence=evidence)
        result = []
        identity: UUID | None
        for spec in FIELDS:
            name = spec.name
            codes = [i.code for i in issues if i.field == name]
            review = [i.code for i in warnings if i.field == name]
            condition = None
            if name == "STITEK" and attributes.get("KSTPR") == "D":
                condition = "KSTPR=D"
            elif name in {"UKONDAT", "KOD_UKON"} and (
                attributes.get("KOD_VETY") in {"3", "4", "9"}
                or attributes.get("UKONDAT")
                or attributes.get("KOD_UKON")
            ):
                condition = "termination"
            elif (
                name
                in {"KOD_ZK", "KOD_OPAK", "VYSLCELK", "ZKDAT", "SERIE_V", "CTISK_V"}
                and attributes.get("KOD_VETY") == "4"
            ):
                condition = "KOD_VETY=4"
            elif name == "ZMENDAT" and attributes.get("KOD_ZMEN") not in {
                None,
                "",
                "0",
            }:
                condition = "KOD_ZMEN!=0"
            if not (
                spec.required
                or condition
                or codes
                or review
                or attributes.get(name)
                or name in suggestions
            ):
                continue
            source, identity, value, first, last = suggestions.get(
                name, ("registry_reporting_records", record_id, None, start, end)
            )
            if spec.generated:
                value = attributes.get(name)
                if name == "IZO":
                    source, identity = "registry_institutions", institution["id"]
                if name == "RDAT":
                    source, identity = "report_profile", None
            if value and attributes.get(name) and attributes.get(name) != value:
                codes.append("registry_source_value_differs")
            result.append(
                FieldGuidance(
                    label_key="registry.fields." + name,
                    read_only=spec.generated,
                    name=name,
                    source=source,
                    source_id=identity,
                    effective_from=first,
                    effective_to=last,
                    required=spec.required and not spec.allow_blank or bool(condition),
                    condition=condition,
                    code_list=spec.code_list,
                    suggested_value=value,
                    issues=codes,
                    study_warnings=review,
                    study_evidence=evidence if name == "PRERUS" else None,
                )
            )
        return result

    return current.transaction(actor, permission, read)


@router.get("/institutions", response_model=list[InstitutionChoice])
def institution_choices(
    actor: CurrentContextDep,
    session: SessionDep,
    assigned_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = (
        "registry.profile.approve" if assigned_only else profile_permission(actor)
    )
    current = service(
        session, "registry_expert_assignments", RegistryExpertAssignment, permission
    )

    def read(fresh: AccessContext) -> object:
        schools = current.repo.table("registry_institutions")
        grants = current.repo.table("registry_expert_assignments")
        query = select(schools.c.id, schools.c.name, schools.c.izo)
        if permission == "registry.profile.approve":
            query = query.join(grants, grants.c.institution_id == schools.c.id).where(
                grants.c.user_id == fresh.user.id, grants.c.active.is_(True)
            )
        return (
            current.repo.db.execute(
                query.order_by(schools.c.name, schools.c.id).offset(offset).limit(limit)
            )
            .mappings()
            .all()
        )

    return current.transaction(actor, permission, read)


@router.get(
    "/institutions/{institution_id}/experts", response_model=list[ExpertAssignmentRead]
)
def experts(
    institution_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "registry_expert_assignments",
        RegistryExpertAssignment,
        "registry.manage",
    )
    return current.transaction(
        actor,
        "registry.manage",
        lambda fresh: current.repo.rows(
            "registry_expert_assignments", institution_id=institution_id
        ),
    )


@router.post(
    "/institutions/{institution_id}/experts", response_model=ExpertAssignmentRead
)
def assign_expert(
    institution_id: UUID,
    payload: AssignExpert,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "registry_expert_assignments",
        RegistryExpertAssignment,
        "registry.manage",
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            repo.one("registry_institutions", id=institution_id)
            key = {"institution_id": institution_id, "user_id": payload.user_id}
            rows = repo.rows("registry_expert_assignments", **key)
            version = rows[0]["version"] if rows else 0
            if version != payload.expected_version:
                reject("stale_revision", "Přidělení se změnilo.")
            if payload.active:
                user = repo.one("users", id=payload.user_id)
                require(
                    user["is_active"]
                    and any(
                        "registry.profile.approve"
                        in current.access.repo.permission_codes(role)
                        for role in current.access.repo.role_codes(payload.user_id)
                    ),
                    "Odborník není dostupný.",
                    reason="registry_expert_unavailable",
                )
            assignment = (
                repo.entity(RegistryExpertAssignment, key)
                if rows
                else RegistryExpertAssignment(**key, active=payload.active)
            )
            assignment.active = payload.active
            assignment.version = version + 1
            repo.add(assignment)
            repo.flush()
            result = ExpertAssignmentRead.model_validate(assignment).model_dump(
                mode="json"
            )
            current.access.repo.audit(
                fresh,
                "registry.expert_assignment",
                "registry_expert_assignments",
                str(institution_id),
                after=result,
            )
            return result

        return execute(
            repo, fresh, payload, "registry.assign_expert", institution_id, apply
        )

    return current.transaction(actor, "registry.manage", action)
