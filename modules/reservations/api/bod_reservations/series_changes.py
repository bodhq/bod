from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant, local_instant, require
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, preview_validation
from bod_core.users.models import utcnow
from pydantic import Field

from .models import ResourceReservation
from .series import (
    SeriesIntervalInput,
    preview_resource,
    series_view,
    validate_aware_interval,
    validate_local_interval,
    validate_recurrence_range,
)
from .service import check_availability


class SeriesChangeInput(SeriesIntervalInput):
    anchor_reservation_id: UUID
    scope: Literal["single", "following"]
    decision: Literal["reschedule", "cancel"]
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    quantity: int | None = Field(default=None, ge=1, le=10000, strict=True)
    purpose: str | None = Field(default=None, min_length=1, max_length=1000)


class SeriesChangeEntry(DomainRead):
    reservation_id: UUID
    position: int
    previous_starts_at: datetime
    previous_ends_at: datetime
    starts_at: datetime | None
    ends_at: datetime | None
    quantity: int
    purpose: str
    decision: Literal["reschedule", "cancel"]


class SeriesChangeIssue(DomainRead):
    code: str
    reason: str
    context: dict[str, Any]


class SeriesChangePreview(DomainRead):
    series_id: UUID
    series_revision: str
    timezone: str
    scope: Literal["single", "following"]
    preview_revision: str
    confirmation_available: bool
    entries: list[SeriesChangeEntry]
    issues: list[SeriesChangeIssue]
    skipped_cancelled_count: int


class ConfirmSeriesChange(SeriesChangeInput, IdempotentCommand):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


def persist_changes(
    repo: DomainRepository, entries: list[SeriesChangeEntry], resource: dict[str, Any]
) -> None:
    # docasne uvolneni vsech dotcenych terminu pred kontrolou noveho planu
    for item in entries:
        row = repo.entity(ResourceReservation, {"id": item.reservation_id})
        row.status = "cancelled"
        repo.add(row)
    repo.flush()
    for item in entries:
        row = repo.entity(ResourceReservation, {"id": item.reservation_id})
        if item.decision == "cancel":
            row.cancelled_at = utcnow()
        else:
            assert item.starts_at is not None and item.ends_at is not None
            verified = check_availability(
                repo,
                resource,
                item.starts_at,
                item.ends_at,
                item.quantity,
                series=True,
            )
            row.starts_at, row.ends_at = item.starts_at, item.ends_at
            row.quantity, row.purpose = item.quantity, item.purpose
            row.status, row.availability_verified = "active", verified
        repo.add(row)
        repo.flush()


def calculate_change(
    repo: DomainRepository,
    fresh: AccessContext,
    series_id: UUID,
    payload: SeriesChangeInput,
) -> SeriesChangePreview:
    current = series_view(repo, fresh, series_id)
    rows = repo.rows("resource_reservations", series_id=series_id)
    anchor = next(
        (row for row in rows if row["id"] == payload.anchor_reservation_id), None
    )
    require(
        anchor is not None,
        "Výskyt nepatří do série.",
        reason="reservation_series_anchor_invalid",
        context={"path": ["anchor_reservation_id"]},
    )
    assert anchor is not None
    require(
        anchor["status"] == "active",
        "Výchozí výskyt již není aktivní.",
        reason="reservation_inactive",
        context={"path": ["anchor_reservation_id"]},
    )
    selected = [
        row
        for row in rows
        if row["id"] == anchor["id"]
        or payload.scope == "following"
        and row["series_position"] > anchor["series_position"]
    ]
    targets = sorted(
        [row for row in selected if row["status"] == "active"],
        key=lambda row: row["series_position"],
    )
    zone = ZoneInfo(current["definition"]["timezone"])
    issues: list[SeriesChangeIssue] = []
    if payload.scope == "following" and any(
        instant(row["starts_at"]) < utcnow() for row in targets
    ):
        issues.append(
            SeriesChangeIssue(
                code="invalid_request",
                reason="reservation_series_past_occurrence",
                context={"path": ["anchor_reservation_id"]},
            )
        )
    if payload.decision == "cancel":
        supplied = [
            name
            for name in ("starts_at", "ends_at", "quantity", "purpose")
            if getattr(payload, name) is not None
        ]
        require(
            not supplied,
            "Zrušení nesmí obsahovat nové parametry rezervace.",
            reason="reservation_series_cancel_payload_invalid",
            context={"path": [supplied[0]], "fields": supplied} if supplied else {},
        )
        first_start = first_end = None
    else:
        require(
            payload.starts_at is not None and payload.ends_at is not None,
            "Změna vyžaduje oba časy výchozího výskytu.",
            reason="reservation_series_interval_required",
            context={"path": ["starts_at" if payload.starts_at is None else "ends_at"]},
        )
        assert payload.starts_at is not None and payload.ends_at is not None
        validate_aware_interval(payload.starts_at, payload.ends_at)
        first_start = payload.starts_at.astimezone(zone).replace(tzinfo=None)
        first_end = payload.ends_at.astimezone(zone).replace(tzinfo=None)
        validate_local_interval(first_start, first_end)
        validate_recurrence_range(
            first_end,
            targets[-1]["series_position"] - anchor["series_position"],
            "ends_at",
        )
    entries = []
    for row in targets:
        start: datetime | None
        end: datetime | None
        if payload.decision == "cancel":
            start, end = instant(row["starts_at"]), instant(row["ends_at"])
        else:
            assert first_start is not None and first_end is not None
            offset = timedelta(weeks=row["series_position"] - anchor["series_position"])
            start, end = (
                local_instant(first_start + offset, zone),
                local_instant(first_end + offset, zone),
            )
            if start is None or end is None or start >= end:
                issues.append(
                    SeriesChangeIssue(
                        code="invalid_request",
                        reason="local_time_ambiguous_or_nonexistent",
                        context={
                            "reservation_id": str(row["id"]),
                            "path": ["entries", row["series_position"]],
                        },
                    )
                )
        entries.append(
            SeriesChangeEntry(
                reservation_id=row["id"],
                position=row["series_position"],
                previous_starts_at=instant(row["starts_at"]),
                previous_ends_at=instant(row["ends_at"]),
                starts_at=start,
                ends_at=end,
                quantity=payload.quantity
                if payload.quantity is not None
                else row["quantity"],
                purpose=payload.purpose
                if payload.purpose is not None
                else row["purpose"],
                decision=payload.decision,
            )
        )
    resource = repo.one("reservable_resources", id=current["resource_id"])
    if not issues:
        issue = preview_validation(
            repo, lambda: persist_changes(repo, entries, resource)
        )
        if issue:
            issues.append(
                SeriesChangeIssue(
                    code=str(issue.code.value),
                    reason=issue.reason or "reservation_series_change_invalid",
                    context=issue.context or {},
                )
            )
    revision = digest(
        {
            "request": payload.model_dump(mode="json"),
            "series_revision": current["revision"],
            "resource": preview_resource(repo, resource),
            "entries": [item.model_dump(mode="json") for item in entries],
            "issues": [issue.model_dump(mode="json") for issue in issues],
        }
    )
    return SeriesChangePreview(
        series_id=series_id,
        series_revision=current["revision"],
        timezone=zone.key,
        scope=payload.scope,
        preview_revision=revision,
        confirmation_available=not issues,
        entries=entries,
        issues=issues,
        skipped_cancelled_count=len(selected) - len(targets),
    )
