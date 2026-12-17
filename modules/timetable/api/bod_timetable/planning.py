from collections.abc import Callable
from dataclasses import replace
from typing import Any, NoReturn
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from pydantic import Field
from sqlmodel import Session

from .checks import TimetableIssue, lesson_issues, summarize_issues
from .diagnostics import version_issues
from .models import TimetableCommands, TimetableEntries
from .planning_schemas import (
    ApplyPlacements,
    AssignmentWeekPlacement,
    PlacementResult,
    PlanningCommand,
)
from .repository import PlanningSnapshot, content_hash, resolved_lessons
from .resources import RESOURCES
from .schemas import TimetableEntriesRead
from .service import TimetableService


def fail(reason: str, message: str, **context: Any) -> NoReturn:
    error = AccessError("conflict", message)
    error.reason = reason
    error.context = context
    raise error


def command(
    current: TimetableService,
    actor: AccessContext,
    payload: PlanningCommand,
    operation: str,
    target_id: UUID,
    apply: Callable[[AccessContext, PlanningSnapshot], DomainRead],
    permission: str = "timetable.edit",
    verify_revision: bool = True,
    authorize_command: Callable[[AccessContext], None] | None = None,
) -> dict[str, Any]:
    request_hash = content_hash(
        {"target_id": target_id, "payload": payload.model_dump(mode="json")}
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        if authorize_command:
            authorize_command(fresh)
        existing = current.repo.rows(
            "timetable_commands", actor_id=fresh.user.id, command_id=payload.command_id
        )
        if existing:
            previous = existing[0]
            if (
                previous["operation"] != operation
                or previous["request_hash"] != request_hash
            ):
                fail(
                    "idempotency_key_reused",
                    "Identifikátor příkazu již patří jinému požadavku.",
                    command_id=str(payload.command_id),
                )
            return dict(previous["response"])
        snapshot = PlanningSnapshot(current.repo)
        revision = snapshot.revision()
        if verify_revision and payload.expected_revision != revision:
            fail(
                "stale_revision",
                "Vstupy se změnily. Načti aktuální data a změnu znovu zkontroluj.",
                expected_revision=payload.expected_revision,
                current_revision=revision,
                target_id=str(target_id),
            )
        response = apply(fresh, snapshot).model_dump(mode="json")
        current.repo.add(
            TimetableCommands(
                actor_id=fresh.user.id,
                command_id=payload.command_id,
                operation=operation,
                request_hash=request_hash,
                response=response,
            )
        )
        current.repo.flush()
        return response

    return current.transaction(actor, permission, action)


def validation_service(
    current: TimetableService, snapshot: PlanningSnapshot
) -> TimetableService:
    result = TimetableService(current.repo.db, current.resource)
    result.repo = snapshot
    return result


def placement_state(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    replacements: list[AssignmentWeekPlacement],
    restored_entries: dict[UUID, dict[str, Any]] | None = None,
) -> tuple[PlanningSnapshot, set[UUID]]:
    version = snapshot.one("timetable_versions", id=version_id)
    require(version["status"] == "draft", "Umístění lze měnit pouze v návrhu.")
    scopes = {(p.teaching_assignment_id, p.cycle_week_id) for p in replacements}
    require(
        len(scopes) == len(replacements), "Zadání a týden jsou v požadavku vícekrát."
    )
    for member in snapshot.rows("teaching_block_members"):
        if (member["teaching_assignment_id"], member["cycle_week_id"]) in scopes:
            missing = [
                m["teaching_assignment_id"]
                for m in snapshot.rows(
                    "teaching_block_members", block_id=member["block_id"]
                )
                if (m["teaching_assignment_id"], m["cycle_week_id"]) not in scopes
            ]
            if missing:
                fail(
                    "block_incomplete",
                    "Pošli celý synchronizační blok.",
                    block_id=str(member["block_id"]),
                    missing_assignment_ids=[str(i) for i in missing],
                )
    old_entries = snapshot.rows("timetable_entries", timetable_version_id=version_id)
    selected = [
        e
        for e in old_entries
        if (e["teaching_assignment_id"], e["cycle_week_id"]) in scopes
    ]
    by_term = {
        (
            e["teaching_assignment_id"],
            e["cycle_week_id"],
            e["day_of_week"],
            e["time_slot_id"],
        ): e
        for e in selected
    }
    pending = []
    validator = validation_service(current, snapshot)
    for replacement in replacements:
        assignment = snapshot.one(
            "teaching_assignments", id=replacement.teaching_assignment_id
        )
        week = snapshot.one("teaching_cycle_weeks", id=replacement.cycle_week_id)
        require(
            assignment["teaching_plan_id"]
            == week["teaching_plan_id"]
            == version["teaching_plan_id"],
            "Zadání a týden musí patřit do plánu varianty.",
        )
        validator.user_role(assignment["teacher_id"], "teacher")
        load = snapshot.one(
            "teaching_assignment_weeks",
            teaching_assignment_id=assignment["id"],
            cycle_week_id=week["id"],
        )
        require(
            len(replacement.terms) <= load["periods"],
            "Počet umístěných hodin překračuje dotaci.",
        )
        require(
            len({(t.day_of_week, t.time_slot_id) for t in replacement.terms})
            == len(replacement.terms),
            "Stejný termín je zadán vícekrát.",
        )
        for term in replacement.terms:
            key = (assignment["id"], week["id"], term.day_of_week, term.time_slot_id)
            old = (
                next((e for e in selected if e["id"] == term.entry_id), None)
                if term.entry_id
                else by_term.get(key)
            )
            if (
                old is None
                and term.entry_id
                and restored_entries
                and term.entry_id in restored_entries
            ):
                require(
                    not snapshot.rows("timetable_entries", id=term.entry_id),
                    "Původní identita položky je již použita jiným záznamem.",
                )
                old = restored_entries[term.entry_id]
            require(
                term.entry_id is None or old is not None,
                "Původní položka nepatří do měněné výuky.",
            )
            require(
                old is None
                or (
                    old["teaching_assignment_id"] == assignment["id"]
                    and old["cycle_week_id"] == week["id"]
                ),
                "Identita položky nesmí přejít na jiné zadání nebo týden.",
            )
            entry = dict(
                id=old["id"] if old else uuid5(version_id, ":".join(map(str, key))),
                timetable_version_id=version_id,
                teaching_assignment_id=assignment["id"],
                cycle_week_id=week["id"],
                **term.model_dump(exclude={"entry_id"}),
                is_locked=old["is_locked"] if old else False,
            )
            validator.validate_entry(entry)
            pending.append(entry)
    by_id = {e["id"]: e for e in pending}
    require(len(by_id) == len(pending), "Identita položky je použita vícekrát.")
    for old in selected:
        if old["is_locked"] and by_id.get(old["id"]) != old:
            fail(
                "entry_locked",
                "Operace by změnila uzamčenou výuku.",
                entry_id=str(old["id"]),
            )
        if by_id.get(old["id"]) != old and snapshot.rows(
            "lesson_occurrences", timetable_entry_id=old["id"]
        ):
            fail(
                "existing_occurrences",
                "Položka má uloženou konkrétní výuku.",
                entry_id=str(old["id"]),
            )
    selected_ids = {e["id"] for e in selected}
    all_entries = [
        e for e in snapshot.rows("timetable_entries") if e["id"] not in selected_ids
    ] + pending
    return snapshot.with_entries(all_entries), {e["id"] for e in pending} | selected_ids


def placement_issues(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    replacements: list[AssignmentWeekPlacement],
    affected_ids: set[UUID],
    *,
    version_findings: list[TimetableIssue] | None = None,
) -> list[TimetableIssue]:
    version = snapshot.one("timetable_versions", id=version_id)
    assignment_ids = {p.teaching_assignment_id for p in replacements}
    scopes = {(p.teaching_assignment_id, p.cycle_week_id) for p in replacements}
    assignments = {a["id"]: a for a in snapshot.rows("teaching_assignments")}
    groups = {g["id"]: g for g in snapshot.rows("teaching_groups")}
    divisions = {
        groups[assignments[i]["group_id"]]["division_id"] for i in assignment_ids
    } - {None}
    issues = (
        version_issues(validation_service(current, snapshot), version)
        if version_findings is None
        else list(version_findings)
    )
    plans = {p["id"]: p for p in snapshot.rows("teaching_plans")}
    year_id = plans[version["teaching_plan_id"]]["school_year_id"]
    # varianty stejneho roku nejsou soubezna vyuka; jejich prekryv hlida publikace
    others = [
        v
        for v in snapshot.rows("timetable_versions")
        if v["status"] != "draft"
        and v["id"] != version_id
        and plans[v["teaching_plan_id"]]["school_year_id"] != year_id
    ]
    if others and not any(i.code == "entry_integrity" for i in issues):
        own_ids = {
            e["id"]
            for e in snapshot.rows("timetable_entries", timetable_version_id=version_id)
        }
        issues.extend(
            i
            for i in lesson_issues(
                snapshot,
                resolved_lessons(snapshot, [*others, version]),
                check_resources=False,
                check_unavailability=False,
                include_warnings=True,
            )
            if own_ids.intersection(i.entry_ids) and set(i.entry_ids) - own_ids
        )
    result = []
    for issue in issues:
        if issue.code == "workload_mismatch":
            continue
        if issue.code == "workload_missing" and not any(
            (a, issue.cycle_week_id) in scopes for a in issue.teaching_assignment_ids
        ):
            continue
        if (
            issue.code == "entry_integrity"
            or (
                issue.severity == "warning"
                and (issue.preference_id is not None or issue.code == "preferred_start")
            )
            or affected_ids.intersection(issue.entry_ids)
            or (
                assignment_ids.intersection(issue.teaching_assignment_ids)
                and (
                    issue.cycle_week_id is None
                    or any(
                        (a, issue.cycle_week_id) in scopes
                        for a in issue.teaching_assignment_ids
                    )
                )
            )
            or issue.division_id in divisions
        ):
            result.append(issue)
    # stejne kolize mohou pochazet z kontroly varianty i publikovane vyuky
    unique = {content_hash(i.model_dump(mode="json")): i for i in result}
    return summarize_issues(list(unique.values()))


def persist_placements(
    current: TimetableService,
    fresh: AccessContext,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    payload: ApplyPlacements,
    restored_entries: dict[UUID, dict[str, Any]] | None = None,
) -> PlacementResult:
    proposed, affected_ids = placement_state(
        current, snapshot, version_id, payload.replacements, restored_entries
    )
    errors = [
        i
        for i in placement_issues(
            current, proposed, version_id, payload.replacements, affected_ids
        )
        if i.severity == "error"
    ]
    if errors:
        fail(
            "placement_invalid",
            "Umístění porušuje pravidla rozvrhu.",
            issues=[i.model_dump(mode="json") for i in errors],
        )
    before = {
        e["id"]: e
        for e in snapshot.rows("timetable_entries")
        if e["id"] in affected_ids
    }
    after = {
        e["id"]: e
        for e in proposed.rows("timetable_entries")
        if e["id"] in affected_ids
    }
    entries_service = TimetableService(
        current.repo.db, next(r for r in RESOURCES if r.name == "timetable_entries")
    )
    changed = {i for i in before.keys() | after.keys() if before.get(i) != after.get(i)}
    # odstranime stare pozice najednou, aby platna vymena nenarazila na unikatnost
    for identity in changed & before.keys():
        entity = current.repo.entity(TimetableEntries, {"id": identity})
        if identity not in after:
            entries_service.audit(fresh, entity, "deleted", before[identity])
        current.repo.remove(entity)
    current.repo.flush()
    for identity in changed & after.keys():
        entity = TimetableEntries.model_validate(after[identity])
        current.repo.add(entity)
        current.repo.flush()
        entries_service.audit(
            fresh,
            entity,
            "updated" if identity in before else "created",
            before.get(identity),
        )
    current.access.repo.audit(
        fresh,
        "timetable.placements_applied",
        "timetable_versions",
        str(version_id),
        before={"revision": payload.expected_revision},
        after={
            "command_id": str(payload.command_id),
            "entry_ids": sorted(map(str, after)),
        },
        operation="updated",
    )
    return PlacementResult(
        command_id=payload.command_id,
        timetable_version_id=version_id,
        revision=PlanningSnapshot(current.repo).revision(),
        entries=[
            TimetableEntriesRead.model_validate(e)
            for e in sorted(after.values(), key=lambda e: str(e["id"]))
        ],
    )


def persist_placement_operation(
    current: TimetableService,
    fresh: AccessContext,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    payload: ApplyPlacements,
) -> PlacementResult:
    from datetime import timedelta

    from bod_core.users.models import utcnow
    from fastapi.encoders import jsonable_encoder

    from .models import TimetableOperations

    proposed, affected_ids = placement_state(
        current, snapshot, version_id, payload.replacements
    )
    result = persist_placements(current, fresh, snapshot, version_id, payload)
    operation = TimetableOperations(
        actor_id=fresh.user.id,
        timetable_version_id=version_id,
        revision=snapshot.revision(),
        replacements=[r.model_dump(mode="json") for r in payload.replacements],
        before=jsonable_encoder(
            [e for e in snapshot.rows("timetable_entries") if e["id"] in affected_ids]
        ),
        after=jsonable_encoder(
            [e for e in proposed.rows("timetable_entries") if e["id"] in affected_ids]
        ),
        status="applied",
        expires_at=utcnow() + timedelta(minutes=15),
        applied_at=utcnow(),
    )
    current.repo.add(operation)
    current.repo.flush()
    result.operation_id = operation.id
    return result


def apply_placements(
    current: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    payload: ApplyPlacements,
) -> dict[str, Any]:
    return command(
        current,
        actor,
        payload,
        "placements",
        version_id,
        lambda fresh, snapshot: persist_placement_operation(
            current, fresh, snapshot, version_id, payload
        ),
    )


def service(session: Session, *, readonly: bool = False) -> TimetableService:
    resource = next(r for r in RESOURCES if r.name == "timetable_versions")
    return TimetableService(session, replace(resource, shared_lock=readonly))


class CloneCommand(PlanningCommand):
    name: str = Field(min_length=1, max_length=150)
    plan_name: str = Field(min_length=1, max_length=150)
