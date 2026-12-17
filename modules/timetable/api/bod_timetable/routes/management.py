from typing import Any
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_rooms.schemas import RoomsRead
from fastapi import Query

from ..management import (
    PublicationCheck,
    VersionDiagnostics,
    VersionOverview,
    build_overview,
    check_publication,
    version_service,
)
from ..priorities import PlanningPriority, planning_priorities
from ..repository import PlanningSnapshot
from ..room_selection import assignment_rooms

router = domain_router("/timetable/timetable-versions", "timetable management")


@router.get("/{version_id}/planning-priorities", response_model=list[PlanningPriority])
def priorities(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    version = current.repo.one("timetable_versions", id=version_id)
    return planning_priorities(current.repo, version)


@router.get(
    "/{version_id}/teaching-assignments/{assignment_id}/suitable-rooms",
    response_model=list[RoomsRead],
)
def rooms_for_assignment(
    version_id: UUID,
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
) -> object:
    """Aktivní učebny podle typu a maximální velikosti skupiny v platnosti verze.

    Výsledek neověřuje obsazenost ani nedostupnost v konkrétním termínu.
    """
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    version = current.repo.one("timetable_versions", id=version_id)
    assignment = current.repo.one("teaching_assignments", id=assignment_id)
    require(
        assignment["teaching_plan_id"] == version["teaching_plan_id"],
        "Zadání patří do jiného plánu.",
    )
    return assignment_rooms(current.repo, version, assignment)[offset : offset + limit]


@router.get("/{version_id}/overview", response_model=VersionOverview)
def overview(version_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    """Úplný přehled jedné varianty včetně úvazků a popisků pro editor rozvrhu."""
    current = version_service(session, readonly=True)
    return current.transaction(
        actor, "timetable.edit", lambda _fresh: build_overview(current, version_id)
    )


@router.get("/{version_id}/publication-check", response_model=PublicationCheck)
def publication_check(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> PublicationCheck:
    """Ověří aktuální návrh bez zápisu, auditu či zmrazení závislostí.

    Výsledek platí pro aktuální data. Publikování kontrolu provede znovu
    v transakci a samostatně vyžaduje timetable.publish.
    """
    current = version_service(session, readonly=True)

    def read(_fresh: Any) -> PublicationCheck:
        snapshot = PlanningSnapshot(current.repo)
        current.repo = snapshot
        version = snapshot.one("timetable_versions", id=version_id)
        return check_publication(current, version)

    return current.transaction(actor, "timetable.edit", read)


@router.get("/{version_id}/diagnostics", response_model=VersionDiagnostics)
def diagnostics(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> VersionDiagnostics:
    """Konkrétní problémy návrhu bez přesunů hodin nebo jiných zápisů.

    Kolize a kapacity se posuzují po dnech včetně změn členství, cyklů,
    kalendářních výjimek a suplování. Opakování mají první datum a počet.
    Publikační kontrola navíc zahrnuje pravidla platnosti a zmrazení.
    """
    current = version_service(session, readonly=True)

    def read(_fresh: Any) -> VersionDiagnostics:
        from ..diagnostics import version_issues

        snapshot = PlanningSnapshot(current.repo)
        current.repo = snapshot
        version = snapshot.one("timetable_versions", id=version_id)
        issues = version_issues(current, version)
        return VersionDiagnostics(
            revision=snapshot.revision(),
            timetable_version_id=version_id,
            publication=check_publication(current, version),
            issues=issues,
            soft_penalty=sum(i.penalty for i in issues),
        )

    return current.transaction(actor, "timetable.edit", read)
