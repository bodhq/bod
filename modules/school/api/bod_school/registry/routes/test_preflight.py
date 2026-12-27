import base64
import binascii
import hashlib
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import instant, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from fastapi import Query
from sqlalchemy import select

from ..collection_engine import current_confirmations
from ..models import RegistryCollectionPreparation, RegistryExternalTestResult
from ..report_access import ReportPermission
from ..report_profile import (
    PROFILE_ID,
    REFERENCE_DATE,
    ReportIssue,
    decrypt,
    profile_revision,
)
from ..supplements import LAYOUTS
from ..test_preflight import (
    M8FileCheck,
    M8FileCheckRead,
    M8FileEvidence,
    PreflightInput,
    PreflightRead,
    TestResultCreate,
    TestResultRead,
    external_result_order,
)

router = domain_router("/registry/collections", "registry external testing")


@router.post("/{collection_id}/test-preflight", response_model=PreflightRead)
def preflight(
    collection_id: UUID,
    payload: PreflightInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def read(_fresh: AccessContext) -> PreflightRead:
        collection = current.repo.one(
            "registry_collection_preparations", id=collection_id
        )
        if payload.content_base64 is not None:
            try:
                content = base64.b64decode(payload.content_base64, validate=True)
            except (ValueError, binascii.Error):
                require(
                    False,
                    "Neplatná data base64.",
                    reason="registry_file_base64_invalid",
                    context={"path": ["content_base64"]},
                )
            require(
                len(content) <= 20000000,
                "Soubor je příliš velký.",
                reason="registry_file_size_limit",
                context={"path": ["content_base64"]},
            )
        else:
            assert payload.xml is not None
            content = payload.xml.encode("utf-8")
        if collection.get("profile_id") == PROFILE_ID:
            from ..xml_validation import validate_xml

            institution = current.repo.one(
                "registry_institutions", id=collection["institution_id"]
            )
            layout = LAYOUTS.get(payload.file_type)
            organization = current.repo.one(
                "registry_organizations", id=institution["organization_id"]
            )
            result = validate_xml(
                content,
                expected_school=(institution["izo"], collection["school_part"]),
                layout=layout,
                expected_red_izo=organization["red_izo"],
            )
            if (
                collection["reference_date"] != REFERENCE_DATE
                or collection["collection_code"] != "M8"
                or institution["kind"].casefold() not in {"ss", "secondary_school"}
            ):
                result["local_valid"] = False
                result["issues"].append(
                    ReportIssue(
                        code="registry_profile_collection_unsupported"
                    ).model_dump(mode="json")
                )
            top_issue = next(
                (
                    item["code"]
                    for item in result["issues"]
                    if item["code"] in {"xml_malformed", "xml_dtd_forbidden"}
                ),
                None,
            )
            return PreflightRead(
                collection_id=collection_id,
                issue=top_issue,
                **{
                    key: value
                    for key, value in result.items()
                    if key != "sent_to_portal"
                },
            )
        require(
            payload.file_type == "SS.026",
            "Sběr nepodporuje přílohy.",
            reason="registry_profile_unsupported",
        )
        issue: Literal["xml_malformed", "xml_dtd_forbidden"] | None = None
        if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper():
            issue = "xml_dtd_forbidden"
        else:
            try:
                ElementTree.fromstring(content, forbid_dtd=True)
            except DefusedXmlException:
                issue = "xml_dtd_forbidden"
            except (ElementTree.ParseError, ValueError, LookupError):
                issue = "xml_malformed"
        return PreflightRead(
            collection_id=collection_id,
            sha256=hashlib.sha256(content).hexdigest(),
            well_formed=issue is None,
            issue=issue,
        )

    return current.transaction(actor, permission, read)


@router.post(
    "/{collection_id}/external-test-results",
    response_model=TestResultRead,
    status_code=201,
)
def record_test_result(
    collection_id: UUID,
    payload: TestResultCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.APPROVE.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.repo.one("registry_collection_preparations", id=collection_id)

        def apply() -> dict[str, Any]:
            collection = current.repo.one(
                "registry_collection_preparations", id=collection_id
            )
            if record_revision(collection) != payload.collection_revision:
                reject("stale_revision", "Podklad sběru se změnil.")
            snapshot_revision = None
            if payload.file_type != "SS.026":
                require(
                    collection.get("profile_id") == PROFILE_ID
                    and payload.snapshot_revision is not None,
                    "Pro přílohu zvolte konkrétní snímek.",
                    reason="registry_external_test_snapshot_required",
                )
                selected = next(
                    (
                        row
                        for row in current.repo.rows(
                            "registry_collection_snapshots", collection_id=collection_id
                        )
                        if record_revision(row) == payload.snapshot_revision
                    ),
                    None,
                )
                if selected is None:
                    reject("stale_revision", "Snímek neodpovídá revizi.")
                assert selected is not None
                files = decrypt(selected["encrypted_payload"]).get(
                    "supplementary_exports", {}
                )
                require(
                    files.get(payload.file_type, {}).get("sha256")
                    == payload.file_sha256,
                    "Otisk neodpovídá zvolené příloze.",
                    reason="registry_external_test_export_mismatch",
                )
                snapshot_revision = payload.snapshot_revision
            elif collection.get("profile_id") is not None:
                matches = current.repo.rows(
                    "registry_collection_snapshots",
                    collection_id=collection_id,
                    export_sha256=payload.file_sha256,
                )
                require(
                    bool(matches),
                    "Výsledek musí odkazovat na přesný export uloženého snímku.",
                    reason="registry_external_test_export_mismatch",
                    context={"path": ["file_sha256"]},
                )
                if payload.snapshot_revision is None:
                    require(
                        len(matches) == 1,
                        "Více snímků má stejný soubor. Zvolte konkrétní revizi snímku.",
                        reason="registry_external_test_snapshot_required",
                        context={"path": ["snapshot_revision"]},
                    )
                    snapshot_revision = record_revision(matches[0])
                elif not any(
                    record_revision(row) == payload.snapshot_revision for row in matches
                ):
                    reject("stale_revision", "Revize snímku neodpovídá exportu.")
                else:
                    snapshot_revision = payload.snapshot_revision
            else:
                require(
                    payload.snapshot_revision is None,
                    "Sběr nemá snímky výkazového profilu.",
                    reason="registry_external_test_snapshot_unsupported",
                )
            require(
                payload.tested_at.tzinfo is not None and payload.tested_at <= utcnow(),
                "Čas testu musí být v minulosti a obsahovat časové pásmo.",
            )
            entity = RegistryExternalTestResult(
                collection_revision=payload.collection_revision,
                snapshot_revision=snapshot_revision,
                collection_id=collection_id,
                file_sha256=payload.file_sha256,
                reported_outcome=payload.reported_outcome,
                evidence_reference=payload.evidence_reference,
                tested_at=payload.tested_at,
                recorded_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.external_test_result_recorded", entity)
            return {"id": str(entity.id)}

        result = execute(
            current.repo,
            fresh,
            payload,
            "registry.external_test_result_record",
            collection_id,
            apply,
        )
        return current.repo.one(
            "registry_external_test_results",
            id=UUID(result["id"]),
            collection_id=collection_id,
        )

    return current.transaction(actor, permission, action)


@router.get(
    "/{collection_id}/external-test-results", response_model=list[TestResultRead]
)
def list_test_results(
    collection_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = ReportPermission.HISTORY.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def read(_fresh: AccessContext) -> list[TestResultRead]:
        current.repo.one("registry_collection_preparations", id=collection_id)
        table = current.repo.table("registry_external_test_results")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.collection_id == collection_id)
            .order_by(
                table.c.tested_at.desc(), table.c.recorded_at.desc(), table.c.id.desc()
            )
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [TestResultRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, permission, read)


@router.post(
    "/{collection_id}/snapshots/{snapshot_id}/test-check",
    response_model=M8FileCheckRead,
)
def check_m8_files(
    collection_id: UUID,
    snapshot_id: UUID,
    payload: M8FileCheck,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    """Porovná celou sadu M8 a vypíše ručně zaznamenané výsledky bez odeslání."""
    permission = ReportPermission.HISTORY.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def read(fresh: AccessContext) -> M8FileCheckRead:
        current.access.require(fresh, ReportPermission.READ.for_actor(fresh))
        repo = current.repo
        collection = repo.one("registry_collection_preparations", id=collection_id)
        row = repo.one(
            "registry_collection_snapshots", id=snapshot_id, collection_id=collection_id
        )
        if (
            record_revision(collection) != payload.collection_revision
            or record_revision(row) != payload.snapshot_revision
            or row["profile_revision"] != profile_revision()
        ):
            reject("stale_revision", "Sběr, snímek nebo profil se změnil.")
        require(
            collection["collection_code"] == "M8"
            and collection["profile_id"] == PROFILE_ID
            and row["encrypted_export"] is not None
            and not any(i["severity"] == "error" for i in row["issues"]),
            "Snímek nemá dostupný export M8.",
            reason="registry_export_unavailable",
        )
        frozen = decrypt(row["encrypted_payload"])
        decisions = current_confirmations(repo, collection["institution_id"])
        for role in ("school", "expert"):
            if role not in decisions or frozen["confirmations"].get(role, {}).get(
                "id"
            ) != str(decisions[role]["id"]):
                reject("stale_revision", "Potvrzení profilu se změnilo.")
        scope = decisions["school"]["supplementary_files"]
        require(
            bool(scope),
            "Škola musí rozhodnout o obou přílohách.",
            reason="registry_supplementary_scope_required",
        )
        required = {"SS.026"}
        if scope["ssa_026"]["required"]:
            required.add("SSa.026")
        if scope["po_026"]["required"]:
            required.update(("PO.026", "SSa.026"))
        expected = {"SS.026": row["export_sha256"]}
        for version, item in frozen.get("supplementary_exports", {}).items():
            expected[version] = item["sha256"]
        require(
            required == set(expected) and payload.files == expected,
            "Sada souborů nebo jejich otisky neodpovídají potvrzenému snímku.",
            reason="registry_external_test_export_mismatch",
        )

        # A legacy result without both revisions cannot attest to this exact set.
        results = repo.rows(
            "registry_external_test_results",
            collection_id=collection_id,
            collection_revision=payload.collection_revision,
            snapshot_revision=payload.snapshot_revision,
        )
        files = []
        for kind, checksum in payload.files.items():
            latest = max(
                (r for r in results if r["file_sha256"] == checksum),
                key=external_result_order,
                default=None,
            )
            files.append(
                M8FileEvidence(
                    file_type=kind,
                    sha256=checksum,
                    reported_outcome=latest["reported_outcome"] if latest else None,
                    tested_at=instant(latest["tested_at"]) if latest else None,
                    evidence_id=latest["id"] if latest else None,
                )
            )
        return M8FileCheckRead(
            collection_id=collection_id,
            collection_revision=payload.collection_revision,
            snapshot_id=snapshot_id,
            snapshot_revision=payload.snapshot_revision,
            profile_revision=row["profile_revision"],
            school_confirmation_id=decisions["school"]["id"],
            expert_confirmation_id=decisions["expert"]["id"],
            files=files,
        )

    return current.transaction(actor, permission, read)
