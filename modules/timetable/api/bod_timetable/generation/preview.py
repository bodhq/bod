from datetime import date
from typing import Any
from uuid import UUID

from bod_school.repository import RosterSnapshot

from ..checks import TimetableIssue
from ..comparison import frozen_snapshot
from ..diagnostics import version_issues
from ..management import VersionOverview, build_overview
from ..planning import fail, placement_state, validation_service
from ..repository import PlanningSnapshot
from ..service import TimetableService
from .progress import placement_result_revision
from .schemas import (
    GenerationAffectedPeople,
    GenerationPreview,
    GenerationPreviewGroup,
    GenerationQuality,
    GenerationResult,
)
from .service import result_replacements


def quality(issues: list[TimetableIssue]) -> GenerationQuality:
    def affected(code: str) -> GenerationAffectedPeople:
        findings = [issue for issue in issues if issue.code == code]
        return GenerationAffectedPeople(
            teachers=len({i.teacher_id for i in findings if i.teacher_id}),
            students=len({student for i in findings for student in i.student_ids}),
        )

    return GenerationQuality(
        soft_penalty=sum(i.penalty for i in issues),
        gap_penalty=sum(i.penalty for i in issues if i.code == "gaps"),
        late_end_penalty=sum(i.penalty for i in issues if i.code == "late_end"),
        gaps=affected("gaps"),
        late_ends=affected("late_end"),
        room_transfers=affected("room_transfer"),
        # stejnou dvojici hodin pocitame jednou bez ohledu na pocet osob a opakovani
        room_transfer_pairs=len(
            {
                frozenset(i.entry_ids)
                for i in issues
                if i.code == "room_transfer" and len(set(i.entry_ids)) == 2
            }
        ),
    )


def preview_groups(
    snapshot: PlanningSnapshot, version: dict[str, Any]
) -> list[GenerationPreviewGroup]:
    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    start = max(version["valid_from"] or year["starts_on"], year["starts_on"])
    end = min(version["valid_to"] or year["ends_on"], year["ends_on"])
    assigned = {
        a["group_id"]
        for a in snapshot.rows("teaching_assignments", teaching_plan_id=plan["id"])
    }
    groups = [
        g
        for g in snapshot.rows("teaching_groups", school_year_id=year["id"])
        if g["id"] in assigned or g["source_class_id"] is not None
    ]
    roster = RosterSnapshot(snapshot)
    memberships: dict[UUID, dict[UUID, list[tuple[date, date]]]] = {}
    for group in groups:
        members: dict[UUID, list[tuple[date, date]]] = {}
        rows = (
            roster.enrollments.get(group["source_class_id"], [])
            if group["membership_mode"] == "class_enrollment"
            else roster.memberships.get(group["id"], [])
        )
        for row in rows:
            left, right = (
                max(start, row["valid_from"]),
                min(end, row["valid_to"] or end),
            )
            if left < right:
                members.setdefault(row["student_id"], []).append((left, right))
        memberships[group["id"]] = members
    identities = {key: set(value) for key, value in memberships.items()}
    divisions = {d["id"]: d["class_id"] for d in snapshot.rows("group_divisions")}
    result = []
    for group in groups:
        scope = {group["id"]}
        if group["source_class_id"] is not None:
            own = memberships[group["id"]]
            for other in groups:
                direct = (
                    other["source_class_id"] == group["source_class_id"]
                    or divisions.get(other["division_id"]) == group["source_class_id"]
                )
                # clenstvi musi platit soucasne, nikoli jen ve stejnem skolnim roce
                shared = (
                    any(
                        max(a, c) < min(b, d)
                        for student in identities[group["id"]] & identities[other["id"]]
                        for a, b in own[student]
                        for c, d in memberships[other["id"]][student]
                    )
                    if not direct
                    else False
                )
                if direct or shared:
                    scope.add(other["id"])
        result.append(
            GenerationPreviewGroup(
                id=group["id"],
                name=group["name"],
                source_class_id=group["source_class_id"],
                scope_ids=sorted(scope, key=str),
            )
        )
    return sorted(
        [group for group in result if assigned.intersection(group.scope_ids)],
        key=lambda group: (group.source_class_id is None, group.name, str(group.id)),
    )


def preview(current: TimetableService, run: dict[str, Any]) -> GenerationPreview:
    if not run["result"]:
        fail("generation_result_missing", "generation_result_missing")
    # oba pohledy vznikaji z jednoho ulozeneho vysledku a jeho puvodnich vstupu
    source = frozen_snapshot(current.repo, run["inputs"])
    version_id: UUID = run["timetable_version_id"]
    version = source.one("timetable_versions", id=version_id)
    result = GenerationResult.model_validate(run["result"])
    proposed, _affected = placement_state(
        current, source, version_id, result_replacements(source, result)
    )
    before_issues = version_issues(validation_service(current, source), version)
    after_issues = version_issues(validation_service(current, proposed), version)
    return GenerationPreview(
        run_id=run["id"],
        result_revision=placement_result_revision(run["result"]),
        input_revision=run["revision"],
        current_revision=PlanningSnapshot(current.repo).revision(),
        groups=preview_groups(source, version),
        before=VersionOverview.model_validate(
            build_overview(current, version_id, snapshot=source)
        ),
        after=VersionOverview.model_validate(
            build_overview(current, version_id, snapshot=proposed)
        ),
        before_quality=quality(before_issues),
        after_quality=quality(after_issues),
        issues=after_issues,
    )
