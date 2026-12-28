from collections.abc import Callable, Sequence
from typing import Any
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.service import require
from bod_core.domain.workflows import audit
from bod_core.people.models import Person
from bod_core.users.models import utcnow
from sqlalchemy.exc import IntegrityError

from .models import (
    ClassEnrollments,
    ParentAccessGrants,
    ParentStudents,
    SchoolImportIdentity,
    SchoolPersonRole,
)
from .people import ImportedPerson, RecordImportRow
from .registry.models import RegistryStudent
from .resources import RESOURCES
from .service import SchoolDomainService


def apply_records(
    current: SchoolDomainService,
    actor: AccessContext,
    request: Any,
    plan_id: UUID,
    *,
    preview_errors: list[AccessError] | None = None,
    invalid: frozenset[tuple[str, int]] = frozenset(),
) -> dict[str, Any]:
    from .imports import ImportParentLinkRow, grant_values

    current.access.require(actor, "people.manage")
    repo = current.repo
    seen: set[str] = set()
    results: list[dict[str, Any]] = []
    changed: list[dict[str, Any]] = []

    def process(
        section: str, rows: Sequence[Any], apply: Callable[[int, Any], None]
    ) -> None:
        for index, raw in enumerate(rows):
            if preview_errors is None:
                apply(index, raw)
                continue
            if (section, index) in invalid:
                continue
            # Keep successful rows visible to dependent links in the outer
            # preview savepoint. Never recover a failed row during confirmation.
            try:
                with repo.db.begin_nested():
                    apply(index, raw)
            except AccessError as error:
                error.context = {"field": f"{section}.{index}", **(error.context or {})}
                preview_errors.append(error)
            except IntegrityError:
                preview_errors.append(
                    AccessError(
                        "conflict",
                        "Řádek porušuje databázové pravidlo.",
                        reason="preview_constraint_conflict",
                        context={"field": f"{section}.{index}"},
                    )
                )

    def apply_person(index: int, data: Any) -> None:
        row = RecordImportRow.model_validate(data)
        require(
            row.external_id not in seen,
            "Externí identita je uvedená vícekrát.",
            reason="record_import_duplicate",
            context={"field": f"records.{index}.external_id"},
        )
        seen.add(row.external_id)
        require(
            bool(row.first_name.strip() and row.last_name.strip()),
            "Jméno a příjmení nesmí být prázdné.",
            reason="person_name_required",
            context={"field": f"records.{index}"},
        )
        identities = repo.rows(
            "school_import_identities",
            source=request.source,
            external_id=row.external_id,
        )
        created = not identities
        updated = False
        if created:
            require(
                row.record_code is None
                or not repo.rows("persons", record_code=row.record_code),
                "Evidenční označení již patří jiné osobě.",
                reason="record_import_code_conflict",
                context={"field": f"records.{index}.record_code"},
            )
            person = Person(
                id=uuid5(plan_id, "person:" + row.external_id),
                first_name=row.first_name,
                last_name=row.last_name,
                email=str(row.email) if row.email else None,
                phone=row.phone,
                gender=row.gender,
            )
            if row.record_code is not None:
                person.record_code = row.record_code
            repo.add(person)
            repo.flush()
            audit(current, actor, "people.created", person)
            repo.add(
                SchoolImportIdentity(
                    source=request.source,
                    external_id=row.external_id,
                    person_id=person.id,
                )
            )
        else:
            person = repo.entity(Person, {"id": identities[0]["person_id"]})
            require(
                person.redirected_to_id is None,
                "Externí identita odkazuje na sloučený záznam.",
                reason="record_import_identity_redirected",
            )
            require(
                row.record_code is None or row.record_code == person.record_code,
                "Externí identita má jiné evidenční označení.",
                reason="record_import_code_conflict",
                context={"field": f"records.{index}.record_code"},
            )
            different = (
                person.first_name != row.first_name
                or person.last_name != row.last_name
                or any(
                    getattr(row, field) is not None
                    and getattr(row, field) != getattr(person, field)
                    for field in ("email", "phone", "gender")
                )
            )
            require(
                not different or row.update_identity,
                "Změna evidenčního jména vyžaduje výslovný výběr.",
                reason="record_import_identity_update_required",
                context={"field": f"records.{index}.update_identity"},
            )
            if different:
                updated = True
                before = person.model_dump()
                person.first_name, person.last_name = row.first_name, row.last_name
                for field in ("email", "phone", "gender"):
                    if getattr(row, field) is not None:
                        setattr(person, field, getattr(row, field))
                person.updated_at = utcnow()
                repo.add(person)
                repo.flush()
                from .people import person_changed

                try:
                    person_changed(
                        current, actor, before, person.model_dump(), row.reason
                    )
                except AccessError as error:
                    if error.status_code == 403 and not error.reason:
                        error.reason = "record_import_registry_permission_required"
                    error.context = {
                        "field": f"records.{index}",
                        **(error.context or {}),
                    }
                    raise
                audit(current, actor, "people.updated", person, before)
        if not repo.rows("school_person_roles", person_id=person.id, role=row.role):
            updated = True
            repo.add(
                SchoolPersonRole(
                    person_id=person.id, role=row.role, created_by=actor.user.id
                )
            )
        repo.flush()
        registry_id = None
        if row.role == "student":
            registry = repo.rows("registry_students", person_id=person.id)
            if not registry:
                updated = True
                from .people import identity_conflict

                accounts = repo.rows("users", person_id=person.id)
                require(
                    not accounts or not identity_conflict(repo, person.id),
                    "Rozpor v propojení účtu.",
                    reason="registry_identity_history_conflict",
                )
                entry = RegistryStudent(
                    linked_user_id=accounts[0]["id"] if accounts else None,
                    person_id=person.id,
                    first_name=row.first_name,
                    last_name=row.last_name,
                    created_by=actor.user.id,
                )
                repo.add(entry)
                repo.flush()
                audit(current, actor, "registry.student_created", entry)
                registry_id = entry.id
            else:
                registry_id = registry[0]["id"]
        enrollment_id = None
        require(
            row.class_id is None or row.role == "student",
            "Třída patří pouze žákovi.",
            reason="record_import_role_class_mismatch",
            context={"field": f"records.{index}.class_id"},
        )
        if row.class_id is None:
            require(
                all(
                    getattr(row, field) is None
                    for field in (
                        "valid_from",
                        "valid_to",
                        "study_field_id",
                        "specialization_id",
                    )
                ),
                "Období a obory vyžadují třídu.",
                reason="school_import_enrollment_without_class",
            )
        else:
            require(
                row.valid_from is not None,
                "Zařazení vyžaduje začátek.",
                reason="school_import_enrollment_start_required",
                context={"field": f"records.{index}.valid_from"},
            )
            parent = repo.one("classes", id=row.class_id)
            year = repo.one("school_years", id=parent["school_year_id"])
            values = {
                field: getattr(row, field)
                for field in (
                    "class_id",
                    "valid_from",
                    "valid_to",
                    "study_field_id",
                    "specialization_id",
                )
            }
            values.update(
                student_id=person.id,
                registry_student_id=registry_id,
                valid_to=row.valid_to or year["ends_on"],
            )
            existing = repo.rows(
                "class_enrollments",
                student_id=person.id,
                class_id=row.class_id,
                valid_from=row.valid_from,
            )
            if existing:
                require(
                    all(existing[0][key] == value for key, value in values.items()),
                    "Existující zařazení se liší.",
                    reason="record_import_enrollment_conflict",
                    context={"field": f"records.{index}.class_id"},
                )
                enrollment_id = existing[0]["id"]
            else:
                current.validate(values, None, actor)
                enrollment = ClassEnrollments.model_validate(values)
                repo.add(enrollment)
                repo.flush()
                current.audit(actor, enrollment, "created", None)
                updated = True
                changed.append(enrollment.model_dump())
                enrollment_id = enrollment.id
        results.append(
            ImportedPerson(
                row=index,
                external_id=row.external_id,
                person_id=person.id,
                registry_student_id=registry_id,
                class_enrollment_id=enrollment_id,
                created_person=created,
                change="added" if created else "changed" if updated else "skipped",
                role=row.role,
            ).model_dump(mode="json")
        )

    process("records", request.records, apply_person)
    repo.flush()
    link_service = SchoolDomainService(
        repo.db, next(r for r in RESOURCES if r.name == "parent_students")
    )
    links: list[dict[str, Any]] = []
    seen_links: set[tuple[UUID, UUID]] = set()

    def apply_link(index: int, raw: Any) -> None:
        link = ImportParentLinkRow.model_validate(raw)
        parent = repo.one(
            "school_import_identities",
            source=request.source,
            external_id=link.parent_external_id,
        )["person_id"]
        student = repo.one(
            "school_import_identities",
            source=request.source,
            external_id=link.student_external_id,
        )["person_id"]
        require(
            (parent, student) not in seen_links,
            "Vazba je v importu uvedena vícekrát.",
            reason="record_import_duplicate_parent_link",
            context={"field": f"parent_links.{index}"},
        )
        seen_links.add((parent, student))
        values = {"parent_id": parent, "student_id": student}
        link_service.validate(values, None, actor)
        existing_link = repo.rows("parent_students", **values)
        if not existing_link:
            entity = ParentStudents(**values)
            repo.add(entity)
            repo.flush()
            link_service.audit(actor, entity, "created", None)
        from types import SimpleNamespace

        from .parent_access import validate_grant

        grant_data = grant_values(link)
        validate_grant(repo, SimpleNamespace(**grant_data), f"parent_links.{index}.")
        existing = [
            grant
            for grant in repo.rows("parent_access_grants", **values)
            if grant["revoked_at"] is None
        ]
        if link.replace_grant_id is not None:
            selected = [
                grant for grant in existing if grant["id"] == link.replace_grant_id
            ]
            require(
                len(selected) == 1,
                "Vybrané pověření není aktuální.",
                reason="school_import_grant_replacement_invalid",
            )
            grant_entity = repo.entity(
                ParentAccessGrants, {"id": link.replace_grant_id}
            )
            before = grant_entity.model_dump()
            (
                grant_entity.revoked_at,
                grant_entity.revoked_by,
                grant_entity.revocation_reason,
            ) = (
                utcnow(),
                actor.user.id,
                link.replacement_reason,
            )
            repo.add(grant_entity)
            repo.flush()
            audit(current, actor, "school.parent_access_revoked", grant_entity, before)
            existing = [
                grant for grant in existing if grant["id"] != link.replace_grant_id
            ]
        if existing:
            require(
                all(
                    all(grant[key] == value for key, value in grant_data.items())
                    for grant in existing
                ),
                "Existující pověření se liší.",
                reason="record_import_parent_grant_conflict",
            )
            grant_id = existing[0]["id"]
        else:
            grant = ParentAccessGrants(**values, **grant_data, created_by=actor.user.id)
            repo.add(grant)
            repo.flush()
            audit(current, actor, "school.parent_access_granted", grant)
            grant_id = grant.id
        links.append(
            {
                "row": index,
                **{key: str(value) for key, value in values.items()},
                "grant_id": str(grant_id),
                "created_link": not existing_link,
                "created_grant": not existing,
                "replaced_grant_id": str(link.replace_grant_id)
                if link.replace_grant_id
                else None,
            }
        )

    process("parent_links", request.parent_links, apply_link)
    current.validate_school()
    if changed:
        current.validate_roster_changes(changed)
    return {
        "plan_id": str(plan_id),
        "status": "completed",
        "rows": [],
        "records": results,
        "parents": [],
        "parent_links": links,
    }
