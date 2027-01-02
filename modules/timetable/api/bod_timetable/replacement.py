from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.users.models import utcnow
from pydantic import Field

from .models import (
    OccurrenceRetirements,
    OccurrenceTransfers,
    TimetableEntries,
    TimetableOrigins,
    TimetablePreferences,
    TimetableVersions,
)
from .planning import command, fail, validation_service
from .planning_schemas import PlanningCommand, Revision
from .publication import PublicationIssue, publication_findings, reject_publication
from .repository import PlanningSnapshot, content_hash, resolved_lessons
from .resources import RESOURCES
from .schemas import TimetableVersionsRead
from .service import TimetableService


class ReplacedLesson(DomainRead):
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    scheduled_date: date
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    change_type: Literal["modified", "cancelled"] | None
    original_teacher_id: UUID
    original_room_id: UUID | None
    original_starts_at: datetime
    original_ends_at: datetime


class OccurrenceTransferPreview(DomainRead):
    lesson_occurrence_id: UUID
    source_entry_id: UUID
    source_scheduled_date: date
    timetable_entry_id: UUID
    scheduled_date: date


class OccurrenceMapping(DomainInput):
    lesson_occurrence_id: UUID
    timetable_entry_id: UUID
    scheduled_date: date | None = None


class OccurrenceMappingCandidates(DomainRead):
    lesson_occurrence_id: UUID
    scheduled_date: date
    timetable_entry_ids: list[UUID]
    other_dates_available: bool


class ReplacementPreviewRequest(DomainInput):
    original_version_id: UUID
    mappings: list[OccurrenceMapping] = Field(default_factory=list, max_length=10000)
    retire_occurrence_ids: list[UUID] = Field(default_factory=list, max_length=10000)


class ReplacementPreview(DomainRead):
    revision: str
    preview_revision: Revision = Field(
        description="Otisk stavu a výběru převodů a ukončení hodin z tohoto náhledu."
    )
    original: TimetableVersionsRead
    replacement: TimetableVersionsRead
    affected_from: date
    affected_to: date
    replaced_lessons: list[ReplacedLesson]
    replacement_lessons: list[ReplacedLesson]
    transferred_lessons: list[ReplacedLesson] = Field(
        default_factory=list,
        description=(
            "Hodiny po převodu do náhradní varianty včetně platných změn. "
            "S occurrence_transfers se párují přes lesson_occurrence_id. "
            "Původní nabídka pro výběr cíle zůstává v replacement_lessons."
        ),
    )
    occurrence_transfers: list[OccurrenceTransferPreview]
    retired_lessons: list[ReplacedLesson]
    mapping_candidates: list[OccurrenceMappingCandidates]
    continuation_version_id: UUID | None
    continuation_occurrence_transfers: list[OccurrenceTransferPreview]
    publication_issues: list[PublicationIssue]
    confirmation_reasons: list[
        Literal[
            "partial_interval_unsupported",
            "history_requires_mapping",
            "history_timezone_mismatch",
            "substitution_slot_unavailable",
        ]
    ]
    incompatible_occurrence_ids: list[UUID]
    can_confirm: bool


class ReplacementCommand(PlanningCommand):
    original_version_id: UUID
    expected_preview_revision: Revision = Field(
        description="Hodnota preview_revision z náhledu se stejnými vstupy."
    )
    mappings: list[OccurrenceMapping] = Field(default_factory=list, max_length=10000)
    retire_occurrence_ids: list[UUID] = Field(default_factory=list, max_length=10000)


def create_continuation(
    current: TimetableService,
    actor: AccessContext,
    original: dict[str, Any],
    preview: ReplacementPreview,
) -> None:
    assert preview.continuation_version_id is not None
    continuation_id = preview.continuation_version_id
    plan = current.repo.one("teaching_plans", id=original["teaching_plan_id"])
    year = current.repo.one("school_years", id=plan["school_year_id"])
    version = TimetableVersions.model_validate(
        original
        | {
            "id": continuation_id,
            "name": str(original["name"])[:134] + " (pokračování)",
            "status": "draft",
            "based_on_version_id": original["id"],
            "valid_from": preview.affected_to,
            "valid_to": original["valid_to"] or year["ends_on"],
            "created_by": actor.user.id,
            "created_at": utcnow(),
            "published_at": None,
        }
    )
    current.repo.add(version)
    current.repo.flush()
    current.audit(actor, version, "created", None)
    origins = {
        (row["entity_type"], row["copy_id"]): row["root_id"]
        for row in current.repo.rows("timetable_origins")
    }
    for table, model, prefix in (
        ("timetable_entries", TimetableEntries, "entry:"),
        ("timetable_preferences", TimetablePreferences, "preference:"),
    ):
        audit_service = TimetableService(
            current.repo.db,
            next(resource for resource in RESOURCES if resource.name == table),
        )
        for row in current.repo.rows(table, timetable_version_id=original["id"]):
            identity = uuid5(continuation_id, prefix + str(row["id"]))
            entity = model.model_validate(
                row | {"id": identity, "timetable_version_id": continuation_id}
            )
            current.repo.add(entity)
            current.repo.flush()
            audit_service.audit(actor, entity, "created", None)
            current.repo.add(
                TimetableOrigins(
                    timetable_version_id=continuation_id,
                    entity_type=table,
                    copy_id=identity,
                    source_id=row["id"],
                    root_id=origins.get((table, row["id"]), row["id"]),
                )
            )
    for transfer in preview.continuation_occurrence_transfers:
        current.repo.add(
            OccurrenceTransfers.model_validate(
                transfer.model_dump(
                    exclude={"source_entry_id", "source_scheduled_date"}
                )
            )
        )
        current.access.repo.audit(
            actor,
            "timetable.occurrence_transferred",
            "lesson_occurrences",
            str(transfer.lesson_occurrence_id),
            before={
                "timetable_entry_id": str(transfer.source_entry_id),
                "scheduled_date": transfer.source_scheduled_date.isoformat(),
            },
            after={
                "timetable_entry_id": str(transfer.timetable_entry_id),
                "scheduled_date": transfer.scheduled_date.isoformat(),
            },
            operation="updated",
        )
    current.repo.flush()
    before = version.model_dump()
    version.status = "published"
    version.published_at = utcnow()
    current.repo.add(version)
    current.repo.flush()
    current.audit(actor, version, "updated", before)


def preview_replacement(
    current: TimetableService,
    original_id: UUID,
    replacement_id: UUID,
    mappings: list[OccurrenceMapping] | None = None,
    retire_occurrence_ids: list[UUID] | None = None,
) -> ReplacementPreview:
    snapshot = PlanningSnapshot(current.repo)
    original = snapshot.one("timetable_versions", id=original_id)
    replacement = snapshot.one("timetable_versions", id=replacement_id)
    original_plan = snapshot.one("teaching_plans", id=original["teaching_plan_id"])
    replacement_plan = snapshot.one(
        "teaching_plans", id=replacement["teaching_plan_id"]
    )
    require(original_id != replacement_id, "Vyber dvě různé varianty.")
    require(original["status"] == "published", "Původní varianta musí být publikovaná.")
    require(replacement["status"] == "draft", "Náhrada musí být návrh.")
    require(
        original_plan["school_year_id"] == replacement_plan["school_year_id"],
        "Varianty musí patřit do stejného školního roku.",
    )
    year = snapshot.one("school_years", id=original_plan["school_year_id"])
    original_start = original["valid_from"]
    original_end = original["valid_to"] or year["ends_on"]
    new_start = replacement["valid_from"]
    new_end = replacement["valid_to"] or year["ends_on"]
    require(
        original_start is not None
        and year["starts_on"] <= original_start < original_end <= year["ends_on"],
        "Původní varianta má neplatnou platnost školního roku.",
        reason="replacement_original_validity_invalid",
    )
    require(new_start is not None, "Náhrada musí mít začátek platnosti.")
    require(
        year["starts_on"] <= new_start < new_end <= year["ends_on"],
        "Neplatná platnost náhrady.",
    )
    affected_from = max(original_start, new_start)
    affected_to = min(original_end, new_end)
    require(affected_from < affected_to, "Platnost variant se nepřekrývá.")
    replaced = [
        ReplacedLesson.model_validate(row)
        for row in resolved_lessons(snapshot, [original], include_cancelled=True)
        if affected_from <= row["scheduled_date"] < affected_to
    ]
    proposed = [
        ReplacedLesson.model_validate(row)
        for row in resolved_lessons(snapshot, [replacement], include_cancelled=True)
    ]
    pieces = []
    if original_start < affected_from:
        pieces.append(original | {"valid_to": affected_from})
    if affected_to < original_end:
        pieces.append(original | {"valid_from": affected_to})
    confirmation_reasons: list[
        Literal[
            "partial_interval_unsupported",
            "history_requires_mapping",
            "history_timezone_mismatch",
            "substitution_slot_unavailable",
        ]
    ] = []
    original_with_occurrences = [row for row in replaced if row.lesson_occurrence_id]
    transfers: list[OccurrenceTransferPreview] = []
    retired: list[ReplacedLesson] = []
    candidates_by_occurrence: list[OccurrenceMappingCandidates] = []
    incompatible_occurrence_ids: list[UUID] = []
    mappings = mappings or []
    requested = {mapping.lesson_occurrence_id: mapping for mapping in mappings}
    require(len(requested) == len(mappings), "Konkrétní hodina má více mapování.")
    old_by_id = {row.lesson_occurrence_id: row for row in original_with_occurrences}
    require(set(requested) <= set(old_by_id), "Mapování obsahuje hodinu mimo náhradu.")
    retire_occurrence_ids = retire_occurrence_ids or []
    retire_ids = set(retire_occurrence_ids)
    require(
        len(retire_ids) == len(retire_occurrence_ids),
        "Hodina je k ukončení uvedena vícekrát.",
    )
    require(retire_ids <= set(old_by_id), "Ukončení obsahuje hodinu mimo náhradu.")
    require(
        not (retire_ids & set(requested)), "Stejnou hodinu nelze převést i ukončit."
    )
    reserved = {
        (
            mapping.timetable_entry_id,
            mapping.scheduled_date or old_by_id[identity].scheduled_date,
        )
        for identity, mapping in requested.items()
    }
    require(len(reserved) == len(requested), "Více hodin míří na stejnou novou hodinu.")
    if original_with_occurrences:
        slots = {slot["id"]: slot for slot in snapshot.rows("time_slots")}
        changes = {
            row["lesson_occurrence_id"]: row for row in snapshot.rows("lesson_changes")
        }
        target_slots = [
            slot
            for slot in slots.values()
            if slot["time_grid_id"] == replacement["time_grid_id"]
        ]
        used: set[tuple[UUID, date]] = set()
        for old_lesson in original_with_occurrences:
            assert old_lesson.lesson_occurrence_id is not None
            all_candidates = [
                new_lesson
                for new_lesson in proposed
                if new_lesson.lesson_occurrence_id is None
                and new_lesson.group_id == old_lesson.group_id
                and new_lesson.subject_id == old_lesson.subject_id
            ]
            selected = requested.get(old_lesson.lesson_occurrence_id)
            if old_lesson.lesson_occurrence_id in retire_ids:
                retired.append(old_lesson)
                continue
            if not all_candidates and selected is None:
                candidates_by_occurrence.append(
                    OccurrenceMappingCandidates(
                        lesson_occurrence_id=old_lesson.lesson_occurrence_id,
                        scheduled_date=old_lesson.scheduled_date,
                        timetable_entry_ids=[],
                        other_dates_available=False,
                    )
                )
                if "history_requires_mapping" not in confirmation_reasons:
                    confirmation_reasons.append("history_requires_mapping")
                continue
            if original_plan["timezone"] != replacement_plan["timezone"]:
                if "history_timezone_mismatch" not in confirmation_reasons:
                    confirmation_reasons.append("history_timezone_mismatch")
                continue
            change = changes.get(old_lesson.lesson_occurrence_id, {})
            replacement_slot = slots.get(change.get("replacement_time_slot_id"))
            if replacement_slot and not any(
                slot["start_time"] == replacement_slot["start_time"]
                and slot["end_time"] == replacement_slot["end_time"]
                for slot in target_slots
            ):
                incompatible_occurrence_ids.append(old_lesson.lesson_occurrence_id)
                if "substitution_slot_unavailable" not in confirmation_reasons:
                    confirmation_reasons.append("substitution_slot_unavailable")
                continue
            candidates = [
                candidate
                for candidate in all_candidates
                if candidate.scheduled_date == old_lesson.scheduled_date
            ]
            candidates_by_occurrence.append(
                OccurrenceMappingCandidates(
                    lesson_occurrence_id=old_lesson.lesson_occurrence_id,
                    scheduled_date=old_lesson.scheduled_date,
                    timetable_entry_ids=sorted(
                        {candidate.timetable_entry_id for candidate in candidates},
                        key=str,
                    ),
                    other_dates_available=any(
                        candidate.scheduled_date != old_lesson.scheduled_date
                        for candidate in all_candidates
                    ),
                )
            )
            if selected is not None:
                selected_date = selected.scheduled_date or old_lesson.scheduled_date
                candidates = [
                    candidate
                    for candidate in all_candidates
                    if candidate.timetable_entry_id == selected.timetable_entry_id
                    and candidate.scheduled_date == selected_date
                ]
                require(
                    len(candidates) == 1,
                    "Mapování neodpovídá skupině, předmětu a datu.",
                )
            else:
                candidates = [
                    candidate
                    for candidate in candidates
                    if (candidate.timetable_entry_id, old_lesson.scheduled_date)
                    not in reserved
                ]
                exact = [
                    candidate
                    for candidate in candidates
                    if candidate.original_teacher_id == old_lesson.original_teacher_id
                    and candidate.original_room_id == old_lesson.original_room_id
                    and candidate.original_starts_at == old_lesson.original_starts_at
                    and candidate.original_ends_at == old_lesson.original_ends_at
                ]
                if len(exact) == 1:
                    candidates = exact
            if (
                len(candidates) != 1
                or (candidates[0].timetable_entry_id, candidates[0].scheduled_date)
                in used
            ):
                if "history_requires_mapping" not in confirmation_reasons:
                    confirmation_reasons.append("history_requires_mapping")
                continue
            target = candidates[0]
            used.add((target.timetable_entry_id, target.scheduled_date))
            transfers.append(
                OccurrenceTransferPreview(
                    lesson_occurrence_id=old_lesson.lesson_occurrence_id,
                    source_entry_id=old_lesson.timetable_entry_id,
                    source_scheduled_date=old_lesson.scheduled_date,
                    timetable_entry_id=target.timetable_entry_id,
                    scheduled_date=target.scheduled_date,
                )
            )
    if confirmation_reasons:
        transfers = []
    continuation_id = (
        uuid5(replacement_id, "continuation-version:" + str(original_id))
        if new_end < original_end
        else None
    )
    continuation_transfers = []
    if continuation_id is not None:
        for row in resolved_lessons(snapshot, [original], include_cancelled=True):
            if (
                new_end <= row["scheduled_date"] < original_end
                and row["lesson_occurrence_id"]
            ):
                continuation_transfers.append(
                    OccurrenceTransferPreview(
                        lesson_occurrence_id=row["lesson_occurrence_id"],
                        source_entry_id=row["timetable_entry_id"],
                        source_scheduled_date=row["scheduled_date"],
                        timetable_entry_id=uuid5(
                            continuation_id, "entry:" + str(row["timetable_entry_id"])
                        ),
                        scheduled_date=row["scheduled_date"],
                    )
                )
    simulated = snapshot.with_entries(snapshot.rows("timetable_entries"))
    simulated.data = simulated.data | {
        "timetable_versions": [
            v for v in snapshot.rows("timetable_versions") if v["id"] != original_id
        ]
        + pieces,
        "timetable_occurrence_transfers": snapshot.rows(
            "timetable_occurrence_transfers"
        )
        + [
            transfer.model_dump(exclude={"source_entry_id", "source_scheduled_date"})
            for transfer in transfers
        ],
    }
    issues = publication_findings(validation_service(current, simulated), replacement)
    transferred_ids = {transfer.lesson_occurrence_id for transfer in transfers}
    transferred_lessons = []
    if transferred_ids:
        transferred_lessons = [
            ReplacedLesson.model_validate(row)
            for row in resolved_lessons(
                simulated, [replacement], include_cancelled=True
            )
            if row["lesson_occurrence_id"] in transferred_ids
        ]
    revision = snapshot.revision()
    preview_revision = content_hash(
        {
            "revision": revision,
            "original_version_id": original_id,
            "replacement_version_id": replacement_id,
            "origins": sorted(
                current.repo.rows(
                    "timetable_origins", timetable_version_id=original_id
                ),
                key=content_hash,
            ),
            "mappings": sorted(
                (mapping.model_dump(mode="json") for mapping in mappings),
                key=lambda row: row["lesson_occurrence_id"],
            ),
            "retire_occurrence_ids": sorted(map(str, retire_ids)),
        }
    )
    return ReplacementPreview(
        revision=revision,
        preview_revision=preview_revision,
        original=TimetableVersionsRead.model_validate(original),
        replacement=TimetableVersionsRead.model_validate(replacement),
        affected_from=affected_from,
        affected_to=affected_to,
        replaced_lessons=replaced,
        replacement_lessons=proposed,
        transferred_lessons=transferred_lessons,
        occurrence_transfers=transfers,
        retired_lessons=retired,
        mapping_candidates=candidates_by_occurrence,
        continuation_version_id=continuation_id,
        continuation_occurrence_transfers=continuation_transfers,
        publication_issues=issues,
        confirmation_reasons=confirmation_reasons,
        incompatible_occurrence_ids=incompatible_occurrence_ids,
        can_confirm=not issues and not confirmation_reasons,
    )


def confirm_replacement(
    current: TimetableService,
    actor: AccessContext,
    replacement_id: UUID,
    payload: ReplacementCommand,
) -> dict[str, object]:
    def apply(
        fresh: AccessContext, _snapshot: PlanningSnapshot
    ) -> TimetableVersionsRead:
        preview = preview_replacement(
            current,
            payload.original_version_id,
            replacement_id,
            payload.mappings,
            payload.retire_occurrence_ids,
        )
        if payload.expected_preview_revision != preview.preview_revision:
            fail(
                "stale_replacement_preview",
                "Náhled neodpovídá potvrzované náhradě. Zkontroluj jej znovu.",
                expected_revision=payload.expected_preview_revision,
                current_revision=preview.preview_revision,
            )
        reject_publication(preview.publication_issues)
        if preview.confirmation_reasons:
            fail(
                preview.confirmation_reasons[0],
                "Náhradu v tomto rozsahu zatím nelze potvrdit.",
                reasons=preview.confirmation_reasons,
            )
        original = current.repo.entity(
            current.resource.model, {"id": payload.original_version_id}
        )
        old = original.model_dump()
        if preview.original.valid_from == preview.affected_from:
            original.is_fully_replaced = True
        else:
            original.valid_to = preview.affected_from
        original.status = "archived"
        current.repo.flush()
        current.audit(fresh, original, "updated", old)
        if preview.continuation_version_id is not None:
            create_continuation(current, fresh, old, preview)
        for lesson in preview.retired_lessons:
            assert lesson.lesson_occurrence_id is not None
            current.repo.add(
                OccurrenceRetirements(
                    lesson_occurrence_id=lesson.lesson_occurrence_id,
                    source_entry_id=lesson.timetable_entry_id,
                    source_scheduled_date=lesson.scheduled_date,
                    replacement_version_id=replacement_id,
                )
            )
            current.access.repo.audit(
                fresh,
                "timetable.occurrence_retired",
                "lesson_occurrences",
                str(lesson.lesson_occurrence_id),
                after={"replacement_version_id": str(replacement_id)},
                operation="updated",
            )
        for transfer in preview.occurrence_transfers:
            current.repo.add(
                OccurrenceTransfers.model_validate(
                    transfer.model_dump(
                        exclude={"source_entry_id", "source_scheduled_date"}
                    )
                )
            )
            current.access.repo.audit(
                fresh,
                "timetable.occurrence_transferred",
                "lesson_occurrences",
                str(transfer.lesson_occurrence_id),
                before={
                    "timetable_entry_id": str(transfer.source_entry_id),
                    "scheduled_date": transfer.source_scheduled_date.isoformat(),
                },
                after={
                    "timetable_entry_id": str(transfer.timetable_entry_id),
                    "scheduled_date": transfer.scheduled_date.isoformat(),
                },
                operation="updated",
            )
        current.repo.flush()
        return TimetableVersionsRead.model_validate(
            current.publish(fresh, {"id": replacement_id}, _actor=fresh)
        )

    return command(
        current,
        actor,
        payload,
        "replace_published_version",
        replacement_id,
        apply,
        permission="timetable.publish",
    )
