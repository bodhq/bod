"""Atomic days off in one editable plan. Published occurrences are independent."""

from collections import Counter
from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid4

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow
from pydantic import Field
from sqlalchemy import select
from sqlmodel import Session

from .czech_terms import CzechSelection, DayOffPeriod, proposals
from .models import TeachingPlanCalendarDays
from .planning_schemas import PlanningCommand
from .resources import RESOURCES
from .schemas import TeachingPlanCalendarDaysCreate
from .service import TimetableService

APPLY = "calendar.days_off"
UNDO = "calendar.days_off_undo"


class CalendarSelection(DomainInput):
    periods: list[DayOffPeriod] = Field(default_factory=list, max_length=100)
    proposals: CzechSelection | None = None
    selected_days: list[date] | None = Field(default=None, min_length=1, max_length=366)


class ApplyDaysOff(CalendarSelection, PlanningCommand):
    def command_data(self) -> dict[str, Any]:
        # Preserve retries of manual commands committed before proposals existed.
        return self.model_dump(
            mode="json", exclude={"proposals"} if self.proposals is None else set()
        )


class DayDecision(DomainRead):
    calendar_date: date
    period: DayOffPeriod
    from_catalog: bool = False
    status: Literal["add", "match", "skip", "conflict", "remove"]
    detail: (
        Literal[
            "outside_year",
            "weekend",
            "unselected",
            "teaching_day",
            "already_free",
            "changed",
            "overlap",
        ]
        | None
    ) = None


class CalendarBatchPreview(DomainRead):
    revision: str
    days: list[DayDecision]
    counts: dict[str, int]
    confirmation_available: bool


class CalendarBatchResult(DomainRead):
    teaching_plan_id: UUID
    batch_id: UUID
    operation: Literal["applied", "reverted"]
    actor_id: UUID
    recorded_at: datetime
    days: list[DayDecision]


def calendar_service(session: Session) -> TimetableService:
    return TimetableService(
        session, next(r for r in RESOURCES if r.name == "teaching_plan_calendar_days")
    )


def history(
    current: TimetableService,
    plan_id: UUID,
    *,
    batch_id: UUID | None = None,
    offset: int = 0,
    limit: int = 50,
) -> list[CalendarBatchResult]:
    current.repo.one("teaching_plans", id=plan_id)
    commands = current.repo.table("timetable_commands")
    query = select(commands.c.response).where(
        commands.c.operation.in_([APPLY, UNDO]),
        commands.c.response["teaching_plan_id"].as_string() == str(plan_id),
    )
    if batch_id:
        query = query.where(
            commands.c.response["batch_id"].as_string() == str(batch_id)
        )
    query = (
        query.order_by(commands.c.created_at.desc(), commands.c.command_id)
        .offset(offset)
        .limit(limit)
    )
    return [
        CalendarBatchResult.model_validate(row)
        for row in current.repo.db.scalars(query)
    ]


def expand(
    selection: CalendarSelection, resolved: list[DayOffPeriod]
) -> dict[date, list[DayOffPeriod]]:
    periods: dict[date, list[DayOffPeriod]] = {}
    require(bool(selection.periods or resolved), "Vyberte návrh nebo období volna.")
    for period in [*resolved, *selection.periods]:
        length = (period.ends_on - period.starts_on).days
        require(
            0 < length <= 366,
            "Neplatné období volna.",
            reason="calendar_period_invalid",
        )
        for index in range(length):
            day = period.starts_on + timedelta(days=index)
            periods.setdefault(day, []).append(period)
            require(len(periods) <= 366, "Příliš mnoho dní v dávce.")
    require(
        set(selection.selected_days or []) <= periods.keys(), "Výběr je mimo období."
    )
    return periods


def evaluate(
    current: TimetableService,
    actor: AccessContext,
    plan_id: UUID,
    selection: CalendarSelection | UUID,
) -> CalendarBatchPreview:
    plan = current.repo.one("teaching_plans", id=plan_id)
    if plan["frozen_at"] is not None:
        reject("calendar_plan_frozen", "Plán výuky je zmrazený.")
    year = current.repo.one("school_years", id=plan["school_year_id"])
    saved = {
        row["calendar_date"]: row
        for row in current.repo.rows(
            "teaching_plan_calendar_days", teaching_plan_id=plan_id
        )
    }
    days: list[DayDecision] = []
    if isinstance(selection, UUID):
        records = history(current, plan_id, batch_id=selection)
        if not records:
            raise AccessError("not_found", "Dávka nepatří tomuto plánu.")
        if any(record.operation == "reverted" for record in records):
            reject("calendar_batch_reverted", "Dávka již byla vrácena.")
        for original in records[0].days:
            row = saved.get(original.calendar_date)
            owned = (
                row is not None
                and row["calendar_batch_id"] == selection
                and not row["is_teaching_day"]
                and row["reason"] == original.period.reason
            )
            days.append(
                DayDecision(
                    calendar_date=original.calendar_date,
                    period=original.period,
                    from_catalog=original.from_catalog,
                    status="remove" if owned else "conflict",
                    detail=None if owned else "changed",
                )
            )
        request: Any = selection
    else:
        request = selection.model_dump(exclude={"command_id", "expected_revision"})
        selected = set(selection.selected_days or [])
        resolved: list[DayOffPeriod] = []
        if choice := selection.proposals:
            catalog = proposals(year["starts_on"], year["ends_on"], choice.region)
            if choice.version != catalog.version:
                reject("stale_revision", "Termíny se změnily. Načtěte nové návrhy.")
            require(
                "spring" not in choice.ids or choice.region is not None,
                "Vyberte okres nebo městskou část pro jarní prázdniny.",
                reason="calendar_region_required",
            )
            resolved = [
                period for period in catalog.periods if period.proposal_id in choice.ids
            ]
        for day, candidates in sorted(expand(selection, resolved).items()):
            holidays = [item for item in candidates if item.kind == "holiday"]
            preferred = holidays or candidates
            period = preferred[0]
            decision = DayDecision(
                calendar_date=day,
                period=period,
                from_catalog=period in resolved,
                status="add",
            )
            if not year["starts_on"] <= day < year["ends_on"]:
                decision.status, decision.detail = "skip", "outside_year"
            elif day.weekday() >= 5:
                decision.status, decision.detail = "skip", "weekend"
            elif selected and day not in selected:
                decision.status, decision.detail = "skip", "unselected"
            elif day in saved:
                if saved[day]["is_teaching_day"]:
                    decision.status, decision.detail = "conflict", "teaching_day"
                else:
                    decision.status, decision.detail = "match", "already_free"
            elif any(item != period for item in preferred):
                decision.status, decision.detail = "conflict", "overlap"
            days.append(decision)
    counts: Counter[str] = Counter(item.status for item in days)
    revision = digest(
        [
            actor.user.id,
            plan,
            year,
            saved,
            request,
            [item.model_dump() for item in days],
        ]
    )
    return CalendarBatchPreview(
        revision=revision,
        days=days,
        counts=dict(counts),
        confirmation_available=bool(counts["add"] or counts["remove"])
        and not counts["conflict"],
    )


def persist(
    current: TimetableService,
    actor: AccessContext,
    plan_id: UUID,
    selection: CalendarSelection | UUID,
    expected_revision: str,
) -> CalendarBatchResult:
    preview = evaluate(current, actor, plan_id, selection)
    if preview.revision != expected_revision:
        reject("stale_revision", "Kalendář se změnil. Zkontrolujte nový náhled.")
    if not preview.confirmation_available:
        reject("calendar_batch_conflict", "Dávku nelze potvrdit.")
    reverting = isinstance(selection, UUID)
    batch_id = selection if isinstance(selection, UUID) else uuid4()
    changed = []
    for day in preview.days:
        if day.status == "add":
            entity = current.apply_create(
                actor,
                TeachingPlanCalendarDaysCreate(
                    teaching_plan_id=plan_id,
                    calendar_date=day.calendar_date,
                    is_teaching_day=False,
                    reason=day.period.reason,
                ),
            )
            assert isinstance(entity, TeachingPlanCalendarDays)
            entity.calendar_batch_id = batch_id
            current.repo.flush()
        elif day.status == "remove":
            current.apply_delete(
                actor, {"teaching_plan_id": plan_id, "calendar_date": day.calendar_date}
            )
        else:
            continue
        changed.append(day)
    return CalendarBatchResult(
        teaching_plan_id=plan_id,
        batch_id=batch_id,
        operation="reverted" if reverting else "applied",
        actor_id=actor.user.id,
        recorded_at=utcnow(),
        days=changed,
    )
