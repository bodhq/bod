from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import execute, reject
from fastapi import Query
from sqlalchemy import select

from ..grading import (
    ActivityResult,
    ActivityResultContext,
    ConvertedGrade,
    ConvertGradeInput,
    GradeProposalInput,
    GradeProposalRead,
    proposal_view,
)
from ..models import ActivityGradeProposal
from ..service import manager, permission

router = domain_router("/activities", "activity results")


@router.get("/versions/{version_id}/results", response_model=list[ActivityResult])
def results(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    graded_on: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def read(fresh: AccessContext) -> list[ActivityResult]:
        version = current.repo.one("activity_versions", id=version_id)
        authorize(manager(fresh, version), "Výsledky patří jinému učiteli.")
        require(version["kind"] == "quiz", "Anketa nemá bodované výsledky.")
        table = current.repo.table("activity_attempts")
        rows = list(
            current.repo.db.execute(
                select(table)
                .where(table.c.version_id == version_id, table.c.status == "submitted")
                .order_by(table.c.submitted_at, table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        )
        proposal_table = current.repo.table("activity_grade_proposals")
        links = {
            row["attempt_id"]: dict(row)
            for row in current.repo.db.execute(
                select(proposal_table).where(
                    proposal_table.c.attempt_id.in_([r["id"] for r in rows])
                )
            ).mappings()
        }
        people = current.repo.people()
        identities = {row["student_id"] for row in rows}
        students = {
            row["id"]: dict(row)
            for row in current.repo.db.execute(
                select(people).where(people.c.id.in_(identities))
            ).mappings()
        }
        group = current.repo.one("teaching_groups", id=version["group_id"])
        subject = current.repo.one("subjects", id=version["subject_id"])
        year = current.repo.one("school_years", id=group["school_year_id"])
        from bod_core.domain.service import instant
        from bod_core.operations.configuration import school_zone

        result = []
        for row in rows:
            student = students[row["student_id"]]
            proposal = links.get(row["id"])
            grade_id = proposal["grade_id"] if proposal else None
            day = (
                graded_on
                or instant(row["submitted_at"])
                .astimezone(school_zone(current.repo))
                .date()
            )
            capabilities = hook_results(
                "activities.grade_capability",
                current.repo,
                fresh,
                dict(row),
                version,
                day,
            )
            blockers = (
                ["activity_grade_already_created"]
                if grade_id
                else capabilities[0]["blockers"]
                if len(capabilities) == 1
                else ["activity_grading_unavailable"]
            )
            name = (
                student["display_name"]
                or " ".join(filter(None, [student["first_name"], student["last_name"]]))
                or student["record_code"]
            )
            result.append(
                ActivityResult(
                    attempt_id=row["id"],
                    student_id=row["student_id"],
                    student_name=name,
                    student_record_code=student["record_code"],
                    teaching_context=ActivityResultContext(
                        group_id=group["id"],
                        group_name=group["name"],
                        subject_id=subject["id"],
                        subject_name=subject["name"],
                        school_year_id=year["id"],
                        school_year_name=year["name"],
                        graded_on=day,
                        period_from=year["starts_on"],
                        period_to=year["ends_on"],
                    ),
                    grade_proposal_id=proposal["id"] if proposal else None,
                    can_create_grade_proposal=proposal is None,
                    can_convert_to_grade=not blockers,
                    grade_conversion_blockers=blockers,
                    number=row["number"],
                    points=row["points"],
                    max_points=len(version["questions"]),
                    submitted_at=row["submitted_at"],
                    revision=record_revision(dict(row)),
                    grade_id=grade_id,
                )
            )
        return result

    return current.transaction(actor, permission(actor), read)


@router.get("/grade-proposals/{proposal_id}", response_model=GradeProposalRead)
def read_grade_proposal(
    proposal_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def read(fresh: AccessContext) -> dict[str, Any]:
        row = current.repo.one("activity_grade_proposals", id=proposal_id)
        attempt = current.repo.one("activity_attempts", id=row["attempt_id"])
        version = current.repo.one("activity_versions", id=attempt["version_id"])
        authorize(manager(fresh, version), "Návrh patří jinému učiteli.")
        return proposal_view(row)

    return current.transaction(actor, permission(actor), read)


@router.post("/grade-proposals", response_model=GradeProposalRead, status_code=201)
def create_grade_proposal(
    payload: GradeProposalInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        attempt = current.repo.one("activity_attempts", id=payload.attempt_id)
        version = current.repo.one("activity_versions", id=attempt["version_id"])
        authorize(manager(fresh, version), "Výsledek patří jinému učiteli.")
        require(version["kind"] == "quiz", "Anketu nelze převést na známku.")

        def apply() -> dict[str, Any]:
            attempt = current.repo.one("activity_attempts", id=payload.attempt_id)
            if record_revision(attempt) != payload.expected_attempt_revision:
                reject("stale_revision", "Výsledek pokusu se změnil.")
            require(attempt["status"] == "submitted", "Návrh vyžaduje dokončený pokus.")
            require(
                len(payload.scale) == len(set(payload.scale))
                and all(value.strip() and len(value) <= 100 for value in payload.scale)
                and payload.value in payload.scale,
                "Hodnota musí patřit do jednoznačné škály.",
            )
            existing = current.repo.rows(
                "activity_grade_proposals", attempt_id=payload.attempt_id
            )
            if existing:
                saved = existing[0]
                require(
                    saved["scale"] == payload.scale
                    and saved["value"] == payload.value
                    and Decimal(str(saved["weight"])) == payload.weight,
                    "Pokus již má jiný uložený návrh.",
                    reason="activity_grade_proposal_exists",
                    context={"grade_proposal_id": str(saved["id"])},
                )
                return GradeProposalRead.model_validate(
                    proposal_view(saved)
                ).model_dump(mode="json")
            entity = ActivityGradeProposal(
                **payload.model_dump(
                    exclude={"command_id", "expected_attempt_revision"}
                ),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.grade_proposal_created", entity)
            return GradeProposalRead.model_validate(
                proposal_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "activities.grade_proposal_create",
            payload.attempt_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/grade-proposals/{proposal_id}/convert", response_model=ConvertedGrade)
def convert_grade_proposal(
    proposal_id: UUID,
    payload: ConvertGradeInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        proposal = current.repo.one("activity_grade_proposals", id=proposal_id)
        attempt = current.repo.one("activity_attempts", id=proposal["attempt_id"])
        version = current.repo.one("activity_versions", id=attempt["version_id"])
        authorize(manager(fresh, version), "Výsledek patří jinému učiteli.")
        authorize(
            "grading.write" in fresh.permissions, "Chybí oprávnění zapisovat hodnocení."
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ActivityGradeProposal, {"id": proposal_id})
            before = entity.model_dump()
            require(
                entity.grade_id is None,
                "Z tohoto pokusu již vzniklo hodnocení.",
                reason="activity_grade_already_created",
            )
            require(
                attempt["status"] == "submitted" and version["kind"] == "quiz",
                "Hodnocení vyžaduje dokončený kvíz.",
            )
            created = hook_results(
                "activities.create_grade",
                current.repo,
                fresh,
                attempt,
                version,
                before,
                payload.period_from,
                payload.period_to,
                payload.graded_on,
            )
            require(
                len(created) == 1 and isinstance(created[0], UUID),
                "Modul hodnocení není dostupný.",
                reason="activity_grading_unavailable",
            )
            entity.grade_id = created[0]
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.grade_converted", entity, before)
            return ConvertedGrade(
                proposal_id=proposal_id,
                attempt_id=entity.attempt_id,
                grade_id=entity.grade_id,
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "activities.grade_convert", proposal_id, apply
        )

    return current.transaction(actor, permission(actor), action)
