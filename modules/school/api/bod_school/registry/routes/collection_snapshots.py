import base64
import re
from datetime import date
from typing import Annotated, Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.auth.mfa import cipher
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Body, Query, Response

from ..collection_engine import calculate_snapshot
from ..collection_snapshots import (
    CollectionSupport,
    CreateSnapshot,
    ReceiptRead,
    ReportReceipt,
    SnapshotPreview,
    SnapshotRead,
    snapshot_view,
)
from ..models import MinistryReceipt, RegistryCollectionSnapshot
from ..report_access import ReportPermission
from ..report_profile import (
    PROFILE_ID,
    decrypt,
    encrypt,
    file_sha256,
    profile_revision,
    serialize_xml,
)
from ..supplements import LAYOUTS, FileType, SupplementInput

router = domain_router("/registry/collections", "immutable registry collections")


def visible_snapshot(actor: AccessContext, result: dict[str, Any]) -> dict[str, Any]:
    # i pri opakovani prikazu se nabidka stazeni ridi aktualnim pravem
    if not ReportPermission.EXPORT.allowed(actor):
        return result | {"export_available": False}
    return result


@router.post("/{collection_id}/snapshot-preview", response_model=SnapshotPreview)
def preview_snapshot(
    collection_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    supplements: Annotated[SupplementInput | None, Body(embed=True)] = None,
) -> object:
    permission = ReportPermission.APPROVE.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> SnapshotPreview:
        collection = current.repo.one(
            "registry_collection_preparations", id=collection_id
        )
        if supplements:
            current.access.require(fresh, ReportPermission.WRITE.for_actor(fresh))
        plan = calculate_snapshot(current.repo, collection, supplements)
        return SnapshotPreview(
            collection_id=collection_id,
            profile_id=PROFILE_ID,
            profile_revision=profile_revision(),
            source_revision=plan["source_revision"],
            confirmation_available=True,
            export_available=plan["export_available"]
            and ReportPermission.EXPORT.allowed(fresh),
            record_count=plan["record_count"],
            student_count=plan["student_count"],
            issues=plan["issues"],
        )

    return current.transaction(actor, permission, read)


@router.post("/{collection_id}/snapshots", response_model=SnapshotRead, status_code=201)
def create_snapshot(
    collection_id: UUID,
    payload: CreateSnapshot,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.APPROVE.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        if payload.supplements:
            current.access.require(fresh, ReportPermission.WRITE.for_actor(fresh))

        def apply() -> dict[str, Any]:
            collection = current.repo.one(
                "registry_collection_preparations", id=collection_id
            )
            plan = calculate_snapshot(current.repo, collection, payload.supplements)
            if payload.expected_source_revision != plan["source_revision"]:
                reject(
                    "registry_snapshot_stale",
                    "Podklady snímku se změnily.",
                    current_revision=plan["source_revision"],
                )
            created_at = utcnow()
            content = None
            filename = (
                "S"
                + plan["payload"]["institution"]["izo"]
                + "_"
                + (collection["school_part"] or "")
                + ".xml"
            )
            supplements = plan["payload"].pop("supplements", {})
            if plan["export_available"]:
                content = serialize_xml(
                    collection | {"filename": filename},
                    plan["payload"]["records"],
                    created_at,
                )
                from ..xml_validation import validate_xml

                validation = validate_xml(content)
                require(
                    validation["local_valid"],
                    "Vytvořený XML soubor neodpovídá místní kontrole profilu.",
                    reason="registry_generated_export_invalid",
                    context={"issues": validation["issues"]},
                )
                exports = {}
                for version, rows in supplements.items():
                    layout = LAYOUTS[version]
                    name = filename.removesuffix(".xml") + layout.suffix + ".xml"
                    data = serialize_xml(
                        collection | {"filename": name},
                        rows,
                        created_at,
                        fields=layout.fields,
                        version=layout.version,
                    )
                    validation = validate_xml(
                        data,
                        layout=layout,
                        expected_school=(
                            plan["payload"]["institution"]["izo"],
                            collection["school_part"],
                        ),
                        expected_red_izo=plan["payload"]["organization"]["red_izo"],
                    )
                    require(
                        validation["local_valid"],
                        "Příloha neodpovídá profilu.",
                        reason="registry_generated_export_invalid",
                        context={"issues": validation["issues"]},
                    )
                    exports[version] = {
                        "filename": name,
                        "sha256": file_sha256(data),
                        "content": base64.b64encode(data).decode("ascii"),
                    }
                if exports:
                    plan["payload"]["supplementary_exports"] = exports
            entity = RegistryCollectionSnapshot(
                collection_id=collection_id,
                number=plan["number"],
                profile_id=PROFILE_ID,
                profile_revision=profile_revision(),
                source_revision=plan["source_revision"],
                encrypted_payload=encrypt(plan["payload"]),
                issues=plan["issues"],
                encrypted_export=cipher().encrypt(content).decode()
                if content is not None
                else None,
                export_sha256=file_sha256(content) if content is not None else None,
                filename=filename if content is not None else None,
                created_by=fresh.user.id,
                created_at=created_at,
            )
            current.repo.add(entity)
            current.repo.flush()
            result = SnapshotRead.model_validate(
                snapshot_view(current.repo, entity.model_dump())
            ).model_dump(mode="json")
            current.access.repo.audit(
                fresh,
                "registry.collection_snapshot_created",
                "registry_collection_snapshots",
                str(entity.id),
                after={
                    key: result[key]
                    for key in (
                        "collection_id",
                        "number",
                        "profile_id",
                        "profile_revision",
                        "source_revision",
                        "export_sha256",
                        "record_count",
                        "student_count",
                        "local_validation_passed",
                    )
                },
            )
            return result

        result = execute(
            current.repo,
            fresh,
            payload,
            "registry.collection_snapshot",
            collection_id,
            apply,
        )

        return visible_snapshot(fresh, result)

    return current.transaction(actor, permission, action)


@router.get("/{collection_id}/snapshots", response_model=list[SnapshotRead])
def list_snapshots(
    collection_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
) -> object:
    permission = ReportPermission.HISTORY.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        current.repo.one("registry_collection_preparations", id=collection_id)
        rows = sorted(
            current.repo.rows(
                "registry_collection_snapshots", collection_id=collection_id
            ),
            key=lambda row: row["number"],
            reverse=True,
        )
        return [
            visible_snapshot(fresh, snapshot_view(current.repo, row))
            for row in rows[offset : offset + limit]
        ]

    return current.transaction(actor, permission, read)


@router.get("/{collection_id}/snapshots/{snapshot_id}", response_model=SnapshotRead)
def read_snapshot(
    collection_id: UUID,
    snapshot_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    include_evidence: bool = False,
) -> object:
    permission = ReportPermission.HISTORY.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        row = current.repo.one("registry_collection_snapshots", id=snapshot_id)
        require(
            row["collection_id"] == collection_id,
            "Snímek patří jinému sběru.",
            reason="registry_snapshot_collection_mismatch",
        )
        if include_evidence:
            current.access.require(fresh, ReportPermission.READ.for_actor(fresh))
        return visible_snapshot(
            fresh, snapshot_view(current.repo, row, include_evidence=include_evidence)
        )

    return current.transaction(actor, permission, read)


@router.get(
    "/{collection_id}/snapshots/{snapshot_id}/export",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/xml": {"schema": {"type": "string", "format": "binary"}}
            }
        }
    },
)
def export_snapshot(
    collection_id: UUID,
    snapshot_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    file_type: FileType = "SS.026",
) -> Response:
    permission = ReportPermission.EXPORT.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> Response:
        row = current.repo.one("registry_collection_snapshots", id=snapshot_id)
        require(
            row["collection_id"] == collection_id,
            "Snímek patří jinému sběru.",
            reason="registry_snapshot_collection_mismatch",
        )
        require(
            row["encrypted_export"] is not None
            and not any(issue["severity"] == "error" for issue in row["issues"]),
            "Snímek nemá dostupný export.",
            reason="registry_export_unavailable",
        )
        filename = row["filename"]
        checksum = row["export_sha256"]
        if file_type == "SS.026":
            content = cipher().decrypt(row["encrypted_export"].encode())
        else:
            stored = (
                decrypt(row["encrypted_payload"])
                .get("supplementary_exports", {})
                .get(file_type)
            )
            require(
                stored is not None,
                "Snímek neobsahuje požadovanou přílohu.",
                reason="registry_export_unavailable",
            )
            content = base64.b64decode(stored["content"], validate=True)
            filename, checksum = stored["filename"], stored["sha256"]
        require(
            file_sha256(content) == checksum,
            "Otisk exportu nesouhlasí s uloženým snímkem.",
            reason="registry_export_integrity_failed",
        )
        current.access.repo.audit(
            fresh,
            "registry.collection_export_downloaded",
            "registry_collection_snapshots",
            str(snapshot_id),
            after={"sha256": checksum, "filename": filename},
        )
        return Response(
            content,
            media_type="application/xml; charset=windows-1250",
            headers={
                "Content-Disposition": 'attachment; filename="' + filename + '"',
                "Cache-Control": "no-store",
                "X-Content-SHA256": checksum,
                "X-Registry-Validation": "local-profile-only",
            },
        )

    return current.transaction(actor, permission, read)


@router.post(
    "/{collection_id}/snapshots/{snapshot_id}/receipts",
    response_model=ReceiptRead,
    status_code=201,
)
def record_receipt(
    collection_id: UUID,
    snapshot_id: UUID,
    payload: ReportReceipt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.APPROVE.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        snapshot = current.repo.one("registry_collection_snapshots", id=snapshot_id)
        require(
            snapshot["collection_id"] == collection_id
            and snapshot["encrypted_export"]
            and snapshot["export_sha256"] == payload.file_sha256,
            "Doklad neodpovídá souboru snímku.",
            reason="registry_receipt_mismatch",
        )

        def apply() -> dict[str, Any]:
            require(
                (payload.corrects_id is not None)
                == bool(
                    payload.correction_reason and payload.correction_reason.strip()
                ),
                "Oprava vyžaduje důvod a doklad.",
                reason="registry_receipt_correction_invalid",
            )
            current.repo.lock_records("receipt:" + str(snapshot_id))
            existing = current.repo.rows(
                "registry_ministry_receipts", snapshot_id=snapshot_id
            )
            if existing:
                last = max(existing, key=lambda r: (r["recorded_at"], r["id"]))
                if (
                    last["id"] != payload.corrects_id
                    or last["file_sha256"] != payload.file_sha256
                ):
                    reject("registry_receipt_stale", "Ověřte poslední doklad snímku.")
            elif payload.corrects_id is not None:
                reject("registry_receipt_mismatch", "Doklad patří jinému snímku.")
            entity = MinistryReceipt(
                snapshot_id=snapshot_id,
                recorded_by=fresh.user.id,
                **payload.model_dump(exclude={"command_id"}),
            )
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.receipt_recorded",
                "registry_ministry_receipts",
                str(entity.id),
                after={
                    "snapshot_id": str(snapshot_id),
                    "reported_outcome": entity.reported_outcome,
                    "corrects_id": str(entity.corrects_id)
                    if entity.corrects_id
                    else None,
                },
            )
            return ReceiptRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.receipt", snapshot_id, apply
        )

    return current.transaction(actor, permission, action)


@router.get(
    "/{collection_id}/snapshots/{snapshot_id}/receipts",
    response_model=list[ReceiptRead],
)
def list_receipts(
    collection_id: UUID,
    snapshot_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    permission = ReportPermission.HISTORY.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> object:
        require(
            current.repo.one("registry_collection_snapshots", id=snapshot_id)[
                "collection_id"
            ]
            == collection_id,
            "Snímek patří jinému sběru.",
            reason="registry_snapshot_collection_mismatch",
        )
        return sorted(
            current.repo.rows("registry_ministry_receipts", snapshot_id=snapshot_id),
            key=lambda r: (r["recorded_at"], r["id"]),
            reverse=True,
        )

    return current.transaction(actor, permission, read)


@router.get("/support", response_model=CollectionSupport)
def support(
    institution_id: UUID,
    profile_id: str,
    school_part: str,
    collection_code: str,
    reference_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    variant: str | None = None,
) -> object:
    from ..report_profile import REFERENCE_DATE

    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        permission,
    )

    def read(fresh: AccessContext) -> CollectionSupport:
        school = current.repo.one("registry_institutions", id=institution_id)
        reasons = []
        if profile_id != PROFILE_ID:
            reasons.append("registry_profile_unsupported")
        if school["kind"].casefold() not in {"ss", "secondary_school"}:
            reasons.append("registry_institution_kind_unsupported")
        if variant:
            reasons.append("registry_collection_variant_unsupported")
        if collection_code != "M8" or reference_date != REFERENCE_DATE:
            reasons.append("registry_profile_collection_unsupported")
        external = bool(reasons)
        if not re.fullmatch("[0-9]{2}", school_part):
            reasons.append("registry_school_part_invalid")
        return CollectionSupport(
            supported=not reasons,
            reasons=reasons,
            next_action="external_processing"
            if external
            else "review_configuration"
            if reasons
            else "prepare",
        )

    return current.transaction(actor, permission, read)
