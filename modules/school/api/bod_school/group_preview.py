from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from pydantic import Field
from sqlmodel import Session

from .models import TeachingGroupMemberships
from .repository import active_on, division_completeness
from .resources import RESOURCES
from .schemas import GroupCandidate, GroupCandidateFilters, PopulateGroupFromFilter
from .service import SchoolDomainService


def selection_revision(current: SchoolDomainService) -> str:
    return digest(
        {
            name: sorted(current.repo.rows(name), key=digest)
            for name in (
                "users",
                "persons",
                "registry_students",
                "school_person_roles",
                "user_roles",
                "role_school_scopes",
                "classes",
                "class_enrollments",
                "school_years",
                "teaching_groups",
                "teaching_group_memberships",
                "group_divisions",
                "study_fields",
                "specializations",
                "school_import_identities",
            )
        }
    )


class MembershipSelection(DomainInput):
    student_ids: list[UUID] = Field(min_length=1, max_length=2000)
    operation: Literal["add", "remove", "replace"] = "add"
    on_date: date
    valid_to: date | None = None


class MembershipConfirmation(RevisionCommand):
    selection: MembershipSelection


class MembershipPlan(DomainRead):
    affected_lesson_ids: list[UUID] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    coverage: list[dict[str, Any]] = Field(default_factory=list)
    overlap_student_ids: list[UUID] = Field(default_factory=list)

    preview_revision: str
    confirmation_available: bool
    added: list[UUID]
    removed: list[UUID]
    retained: list[UUID]
    blockers: list[str]


def membership_selection(
    group_id: UUID,
    selection: MembershipSelection,
    actor: AccessContext,
    session: Session,
    command: MembershipConfirmation | None = None,
) -> object:
    current = SchoolDomainService(
        session, next(r for r in RESOURCES if r.name == "teaching_group_memberships")
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            group = repo.one("teaching_groups", id=group_id)
            desired = set(selection.student_ids)
            existing = {
                row["student_id"]: row
                for row in repo.rows("teaching_group_memberships", group_id=group_id)
                if active_on(row, selection.on_date)
            }
            added = (
                desired - existing.keys() if selection.operation != "remove" else set()
            )
            removed = (
                existing.keys() - desired
                if selection.operation == "replace"
                else existing.keys() & desired
                if selection.operation == "remove"
                else set()
            )
            from bod_core.modules import hook_results

            year = repo.one("school_years", id=group["school_year_id"])
            end = selection.valid_to or year["ends_on"]
            lessons = sorted(
                {
                    identity
                    for values in hook_results(
                        "school.membership_lessons",
                        repo,
                        fresh,
                        group_id,
                        selection.on_date,
                        end,
                    )
                    for identity in values
                }
            )
            overlaps = sorted(
                {
                    row["student_id"]
                    for row in repo.rows(
                        "teaching_group_memberships", group_id=group_id
                    )
                    if row["student_id"] in added
                    and row["valid_from"] < end
                    and (not row["valid_to"] or selection.on_date < row["valid_to"])
                }
            )
            coverage: list[dict[str, Any]] = []
            revision = digest(
                [group_id, selection.model_dump(), selection_revision(current), lessons]
            )
            if command and command.expected_revision != revision:
                reject("stale_preview", "Obnovte náhled členství.")

            def write() -> None:
                require(
                    not overlaps,
                    "Členství se překrývá.",
                    reason="group_membership_overlap",
                )
                require(
                    group["membership_mode"] == "explicit",
                    "Skupina nemá ruční členství.",
                    reason="group_membership_derived",
                )
                require(
                    len(desired) == len(selection.student_ids),
                    "Výběr obsahuje duplicity.",
                    reason="group_selection_duplicate",
                )
                require(
                    selection.operation != "remove" or desired <= existing.keys(),
                    "Žák není členem.",
                    reason="group_membership_missing",
                )
                require(
                    not removed or selection.valid_to is None,
                    "Odebrání nemá datum konce.",
                    reason="group_removal_interval_invalid",
                )
                year = repo.one("school_years", id=group["school_year_id"])
                current.within_year(selection.on_date, selection.valid_to, year)
                for uid in sorted(removed):
                    row = existing[uid]
                    require(
                        row["valid_from"] < selection.on_date,
                        "Členství nelze ukončit v den zahájení.",
                        reason="group_membership_empty_interval",
                    )
                    entity = repo.entity(TeachingGroupMemberships, {"id": row["id"]})
                    entity.valid_to = selection.on_date
                    current.validate(entity.model_dump(), row, fresh)
                    repo.add(entity)
                    repo.flush()
                    current.audit(fresh, entity, "updated", row)
                if added:
                    current._populate_filtered_group(
                        group,
                        PopulateGroupFromFilter(
                            filters=GroupCandidateFilters(
                                on_date=selection.on_date, student_ids=sorted(added)
                            ),
                            valid_to=selection.valid_to,
                        ),
                        fresh,
                    )
                if removed:
                    current.validate_school()
                    current.validate_roster_changes([existing[uid] for uid in removed])

                if group["division_id"]:
                    coverage.extend(
                        division_completeness(
                            repo, group["division_id"], selection.on_date, end
                        )
                    )

            blockers = []
            if command:
                write()
            else:
                error = preview_validation(repo, write)
                if error:
                    blockers.append(error.reason or error.code.value)
            return MembershipPlan(
                preview_revision=revision,
                confirmation_available=not blockers,
                added=sorted(added),
                removed=sorted(removed),
                retained=sorted(existing.keys() - removed),
                affected_lesson_ids=lessons,
                overlap_student_ids=overlaps,
                coverage=coverage,
                warnings=(["group_coverage_incomplete"] if coverage else [])
                + (["group_lessons_affected"] if lessons else []),
                blockers=blockers,
            ).model_dump(mode="json")

        if command:
            return execute(
                repo, fresh, command, "school.membership_selection", group_id, apply
            )
        return apply()

    return current.transaction(actor, "school.manage", action)


class GroupPreview(DomainRead):
    id: UUID
    revision: str
    expires_at: datetime
    total: int
    candidates: list[GroupCandidate]
    offset: int
    limit: int
