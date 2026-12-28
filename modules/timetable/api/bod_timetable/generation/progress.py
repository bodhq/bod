from collections import Counter
from datetime import datetime
from typing import Any

from ..repository import content_hash
from .schemas import (
    MAX_QUALITY_POINTS,
    GenerationPlacementChanges,
    GenerationQualityPoint,
    GenerationResult,
)


def placement_result_revision(result: dict[str, Any]) -> str:
    # zmena prokazane meze nesmi zneplatnit uz prohlednute rozmisteni
    return content_hash(
        {key: value for key, value in result.items() if key != "search_statistics"}
    )


def record_quality_progress(
    candidate: GenerationResult,
    previous: GenerationResult | None,
    now: datetime,
    *,
    attempt: int = 1,
) -> None:
    if (
        previous is not None
        and candidate.calculation_version != previous.calculation_version
    ):
        # body pocitane jinou verzi skore nelze srovnavat v jednom prubehu
        previous = None

    def quality(result: GenerationResult) -> tuple[bool, int, float]:
        missing_rooms = sum(
            term.room_id is None
            for replacement in result.replacements
            for term in replacement.terms
        )
        return not result.complete, missing_rooms, result.soft_penalty

    improved = previous is not None and quality(candidate) < quality(previous)
    candidate.progress_tracking_started_at = (
        previous.progress_tracking_started_at or now if previous else now
    )
    candidate.last_improvement_at = (
        now if improved else previous.last_improvement_at if previous else None
    )
    candidate.improvement_count = (previous.improvement_count if previous else 0) + int(
        improved
    )

    history = list(previous.quality_history) if previous else []
    if not history or improved or history[-1].attempt != attempt:
        history.append(
            GenerationQualityPoint(
                attempt=attempt,
                recorded_at=now,
                complete=candidate.complete,
                placed_periods=candidate.placed_periods,
                required_periods=candidate.required_periods,
                missing_rooms=quality(candidate)[1],
                soft_penalty=candidate.soft_penalty,
            )
        )
    if len(history) > MAX_QUALITY_POINTS:
        # zmensime starsi prubeh, prvni i posledni skutecny bod zustavaji
        history = [history[0], *history[1:-1:2], history[-1]]
    candidate.quality_history = history


def placement_changes(result: GenerationResult) -> GenerationPlacementChanges:
    # pri novem sestaveni se meni id i u hodin se stejnym umistenim
    def terms(side: str) -> Counter[tuple[Any, ...]]:
        return Counter(
            (
                row["teaching_assignment_id"],
                row["cycle_week_id"],
                row["day_of_week"],
                row["time_slot_id"],
                row.get("room_id"),
            )
            for difference in result.differences
            if (row := difference.get(side))
        )

    def scopes(entries: Counter[tuple[Any, ...]]) -> Counter[tuple[Any, ...]]:
        return Counter(key[:2] for key in entries.elements())

    before, after = terms("before"), terms("after")
    original, proposed = scopes(before - after), scopes(after - before)
    return GenerationPlacementChanges(
        changed=(original & proposed).total(),
        added=(proposed - original).total(),
        removed=(original - proposed).total(),
    )
