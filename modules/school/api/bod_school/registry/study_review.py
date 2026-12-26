from datetime import date, timedelta
from typing import Any

from .report_profile import REFERENCE_DATE, ReportIssue, code_indexes, parse_date

ADMISSIONS = {"started", "transfer_in"}
DEPARTURES = {"ended", "transfer_out"}
CHANGES = {
    "field_changed": ("field_code", "OBOR", "RASO"),
    "form_changed": ("form_code", "FST", "RAFS"),
}


def study_codes(event: dict[str, Any]) -> dict[str, str]:
    """Souběh změn vyjadřují dvě samostatné události se stejným datem."""
    kind = event["event_type"]
    return {
        field: event[source]
        for change, (source, field, _) in CHANGES.items()
        if (kind in ADMISSIONS or kind == change) and event[source]
    }


def adjacent_records(previous: dict[str, Any], following: dict[str, Any]) -> bool:
    # konec platnosti vykazove vety je vcetne uvedeneho dne
    end = previous["effective_to"]
    return end is not None and following["effective_from"] - end == timedelta(days=1)


def interruption_months(periods: list[tuple[date, date]]) -> tuple[int, int]:
    # navrat uz do preruseni nepatri, stejny mesic zapocteme jen jednou
    full = touched = 0
    last_month = -1
    for start, end in periods:
        first = start.year * 12 + start.month
        stop = end.year * 12 + end.month
        full += max(0, stop - first - int(start.day != 1))
        last = stop - int(end.day == 1)
        touched += max(0, last - max(first - 1, last_month))
        last_month = last
    return full, touched


def study_warnings(
    history: list[dict[str, Any]],
    record: dict[str, Any],
    attributes: dict[str, str | None],
    previous: dict[str, str | None] | None = None,
    *,
    evidence: dict[str, Any] | None = None,
) -> list[ReportIssue]:
    # metodicke kontroly jsou pouze podkladem pro pracovnika matriky
    warnings: dict[tuple[str, str], ReportIssue] = {}
    start = record["effective_from"]
    end = min(record["effective_to"] or REFERENCE_DATE, REFERENCE_DATE)
    if start > end or attributes.get("KOD_VETY") in {"6", "7"}:
        return []

    def warn(
        code: str, field: str, event: dict[str, Any] | None = None, **details: Any
    ) -> None:
        key = (code, field)
        if key not in warnings:
            warnings[key] = ReportIssue(
                code=code, severity="warning", field=field, context=details
            )
        if event:
            warnings[key].context.setdefault("event_ids", []).append(str(event["id"]))

    state: dict[str, Any] | None = None
    opening: dict[str, Any] | None = None
    interrupted: dict[str, Any] | None = None
    boundary_event: dict[str, Any] | None = None
    episodes: list[dict[str, Any]] = []
    change_ids: dict[str, str] = {}
    periods: list[tuple[date, date]] = []
    changes: set[str] = set()

    def close_interruption(stop: date, closing: dict[str, Any] | None = None) -> None:
        if interrupted is None or stop <= interrupted["effective_on"]:
            return
        first = interrupted["effective_on"]
        complete, started = interruption_months([(first, stop)])
        episodes.append(
            dict(
                start_event_id=str(interrupted["id"]),
                end_event_id=str(closing["id"]) if closing else None,
                first_day=first.isoformat(),
                stop_exclusive=stop.isoformat(),
                full_months=complete,
                touched_months=started,
            )
        )
        if started > 24:
            warn(
                "registry_study_interruption_limit_review",
                "PRERUS",
                interrupted,
                limit_months=24,
            )
        if (
            closing
            and closing["event_type"] in DEPARTURES
            and start <= closing["effective_on"] <= end
        ):
            warn(
                "registry_study_departure_during_interruption_review",
                "PRIZN_ST",
                closing,
                interruption_id=str(interrupted["id"]),
            )
        if periods and periods[-1][1] == first:
            first = periods.pop()[0]
        periods.append((first, stop))

    for event in history:
        day = event["effective_on"]
        kind = event["event_type"]
        if day > end:
            # The next day's return can close this episode without changing
            # the state or number of days in the current record.
            if day == end + timedelta(days=1) and day <= REFERENCE_DATE:
                if kind in CHANGES:
                    continue
                if kind == "resumed" or kind in DEPARTURES:
                    boundary_event = event
            break
        in_record = day >= start
        if kind in CHANGES:
            if not in_record:
                continue
            source, field, codes = CHANGES[kind]
            if event[source] not in code_indexes()[codes]:
                warn("registry_study_change_code_unverified", field, event)
            if day == start:
                changes.add(field)
                change_ids[field] = str(event["id"])
                if attributes.get("KOD_ZMEN") != "1":
                    warn("registry_study_change_kind_review", "KOD_ZMEN", event)
                if parse_date(attributes.get("ZMENDAT")) != day:
                    warn("registry_study_change_date_review", "ZMENDAT", event)
                if previous and previous.get(field) == attributes.get(field):
                    warn("registry_study_change_value_unchanged", field, event)
            continue

        prior = state["event_type"] if state else None
        if in_record:
            if state and state["effective_on"] == day:
                warn("registry_study_same_day_transitions", "PLAT_ZAC", event)
            if kind in ADMISSIONS and prior and prior not in DEPARTURES:
                warn("registry_study_admission_overlap", "ZAHDAT", event)
            if kind not in ADMISSIONS and (not prior or prior in DEPARTURES):
                warn("registry_study_transition_without_admission", "ZAHDAT", event)
            if kind == "resumed" and interrupted is None:
                warn("registry_study_resume_without_interruption", "PRERUS", event)
            if kind == "interrupted" and interrupted is not None:
                warn("registry_study_interruption_overlap", "PRERUS", event)
            if kind in {"interrupted", "resumed"} and day > start:
                warn("registry_study_status_boundary_review", "PLAT_KON", event)

        if kind in ADMISSIONS:
            periods.clear()
            episodes.clear()
            if day <= start:
                warnings.pop(
                    ("registry_study_interruption_limit_review", "PRERUS"), None
                )
            interrupted = None
        elif kind == "interrupted":
            interrupted = interrupted or event
        elif kind == "resumed" or kind in DEPARTURES:
            close_interruption(day, event)
            interrupted = None
        state = event
        if day <= start:
            opening = event

    if previous and not (
        opening
        and opening["event_type"] in ADMISSIONS
        and opening["effective_on"] == start
    ):
        for field in ("OBOR", "FST"):
            if field not in changes and previous.get(field) != attributes.get(field):
                warn("registry_study_change_event_missing", field)

    if opening and opening["event_type"] in {"interrupted", "resumed"}:
        paused = opening["event_type"] == "interrupted"
        if attributes.get("KOD_VETY") != ("2" if paused else "1"):
            warn("registry_study_period_state_review", "KOD_VETY", opening)
        if (attributes.get("PRIZN_ST") == "6") != paused or (
            not paused
            and opening["effective_on"] == start
            and attributes.get("PRIZN_ST") != "2"
        ):
            warn("registry_study_status_flag_review", "PRIZN_ST", opening)

    if (
        state
        and state["event_type"] in DEPARTURES
        and (
            state["effective_on"] < start
            or attributes.get("KOD_VETY") in {"3", "4", "9"}
        )
    ):
        if parse_date(attributes.get("UKONDAT")) != state["effective_on"]:
            warn("registry_study_period_termination_review", "UKONDAT", state)
        reason = state["reason_code"]
        if reason not in code_indexes()["RAUV"]:
            warn("registry_study_termination_reason_unverified", "KOD_UKON", state)
        elif attributes.get("KOD_UKON") != reason:
            warn("registry_study_termination_reason_mismatch", "KOD_UKON", state)

    # PRERUS reflects completed episodes. The interval still in progress
    # at the end of the record counts only towards the single-episode limit.
    _, completed = interruption_months(periods)
    close_interruption(end + timedelta(days=1), boundary_event)
    full, touched = interruption_months(periods)
    if evidence is not None:
        evidence.update(
            episodes=episodes,
            full_months=full,
            touched_months=touched,
            completed_touched_months=completed,
            changes=change_ids,
        )
    months = attributes.get("PRERUS") or ""
    if (
        months.isascii()
        and months.isdecimal()
        and len(months) <= 2
        and int(months) != completed
    ):
        warn(
            "registry_study_interruption_months_review",
            "PRERUS",
            episodes=episodes,
            full_months=full,
            touched_months=touched,
            completed_touched_months=completed,
        )
    return list(warnings.values())
