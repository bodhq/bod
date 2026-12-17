"""School membership queries over the shared domain repository."""

import unicodedata
from collections import Counter, defaultdict
from datetime import date
from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import require
from sqlalchemy import select

from .schemas import GroupCandidateFilters


def normalized(value: str) -> str:
    return "".join(
        c
        for c in unicodedata.normalize("NFKD", value.casefold())
        if not unicodedata.combining(c)
    )


def group_candidates(
    repo: DomainRepository,
    group: dict[str, Any],
    filters: GroupCandidateFilters,
) -> list[dict[str, Any]]:
    """Return the complete filtered selection before any preview pagination."""
    if filters.gender is not None and not repo.rows(
        "data_policies", dataset="users.gender"
    ):
        from bod_core.operations.service import reject

        reject(
            "data_policy_missing",
            "Před použitím pohlaví doplň ověřené podmínky zpracování "
            "ve školním nastavení.",
            dataset="users.gender",
        )
    day = filters.on_date
    year = repo.one("school_years", id=group["school_year_id"])
    require(year["starts_on"] <= day < year["ends_on"], "Datum je mimo školní rok.")
    source = group["source_class_id"]
    if group["division_id"]:
        division = repo.one("group_divisions", id=group["division_id"])
        require(day >= division["effective_from"], "Dělení ještě neplatí.")
        source = division["class_id"]
    enrollments, classes, users = (
        repo.table(t) for t in ("class_enrollments", "classes", "people")
    )
    query = (
        select(
            enrollments,
            classes.c.name.label("class_name"),
            users.c.username,
            users.c.record_code,
            users.c.account_id,
            users.c.first_name,
            users.c.last_name,
            users.c.display_name,
            users.c.gender,
        )
        .join(classes, enrollments.c.class_id == classes.c.id)
        .join(users, enrollments.c.student_id == users.c.id)
        .where(
            classes.c.school_year_id == group["school_year_id"],
            enrollments.c.valid_from <= day,
            (enrollments.c.valid_to.is_(None)) | (enrollments.c.valid_to > day),
            users.c.is_active.is_(True),
        )
    )
    for column, value in (
        (enrollments.c.class_id, source),
        (enrollments.c.class_id, filters.class_id),
        (enrollments.c.study_field_id, filters.study_field_id),
        (enrollments.c.specialization_id, filters.specialization_id),
        (users.c.gender, filters.gender),
    ):
        if value is not None:
            query = query.where(column == value)
    if filters.class_ids:
        query = query.where(enrollments.c.class_id.in_(filters.class_ids))
    if filters.grade_level is not None:
        query = query.where(classes.c.grade_level == filters.grade_level)
    if filters.student_ids is not None:
        query = query.where(enrollments.c.student_id.in_(filters.student_ids))
    if filters.excluded_student_ids:
        query = query.where(
            enrollments.c.student_id.not_in(filters.excluded_student_ids)
        )
    members = (
        group_students(repo, group["id"], day)
        if repo.rows("teaching_groups", id=group["id"])
        else set()
    )
    tokens = normalized(filters.q).split()
    result = []
    for row in repo.db.execute(query).mappings():
        if filters.exclude_members and row["student_id"] in members:
            continue
        name = normalized(
            " ".join(
                row[k] or ""
                for k in ("first_name", "last_name", "display_name", "username")
            )
        )
        if all(token in name for token in tokens):
            result.append(dict(row) | {"is_member": row["student_id"] in members})
    if filters.student_ids is not None:
        require(
            len(set(filters.student_ids)) == len(filters.student_ids),
            "Výběr obsahuje duplicity.",
            reason="group_selection_duplicate",
        )
        missing = set(filters.student_ids) - {row["student_id"] for row in result}
        require(
            not missing,
            "Někteří žáci nejsou pro výběr dostupní.",
            reason="group_selection_unavailable",
            context={"student_ids": sorted(map(str, missing))},
        )
    result.sort(
        key=lambda r: (
            normalized(r["last_name"] or ""),
            normalized(r["first_name"] or ""),
            r["username"],
            str(r["student_id"]),
        )
    )
    return result


def active_on(row: dict[str, Any], day: date) -> bool:
    return row["valid_from"] <= day and (
        row["valid_to"] is None or day < row["valid_to"]
    )


def group_students(repo: DomainRepository, group_id: UUID, day: date) -> set[UUID]:
    group = repo.one("teaching_groups", id=group_id)
    year = repo.one("school_years", id=group["school_year_id"])
    if not year["starts_on"] <= day < year["ends_on"]:
        return set()
    if group["membership_mode"] == "class_enrollment":
        rows = repo.rows("class_enrollments", class_id=group["source_class_id"])
    else:
        rows = repo.rows("teaching_group_memberships", group_id=group_id)
    return {row["student_id"] for row in rows if active_on(row, day)}


class RosterSnapshot:
    """Load memberships once for resolving many timetable dates in a request."""

    def __init__(self, repo: DomainRepository) -> None:
        self.groups = {r["id"]: r for r in repo.rows("teaching_groups")}
        self.years = {r["id"]: r for r in repo.rows("school_years")}
        self.enrollments: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
        self.memberships: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
        for row in repo.rows("class_enrollments"):
            self.enrollments[row["class_id"]].append(row)
        for row in repo.rows("teaching_group_memberships"):
            self.memberships[row["group_id"]].append(row)
        self.cache: dict[tuple[UUID, date], set[UUID]] = {}

    def students(self, group_id: UUID, day: date) -> set[UUID]:
        key = (group_id, day)
        if key not in self.cache:
            group = self.groups[group_id]
            year = self.years[group["school_year_id"]]
            if not year["starts_on"] <= day < year["ends_on"]:
                self.cache[key] = set()
            else:
                rows = (
                    self.enrollments[group["source_class_id"]]
                    if (group["membership_mode"] == "class_enrollment")
                    else self.memberships[group_id]
                )
                self.cache[key] = {r["student_id"] for r in rows if active_on(r, day)}
        return self.cache[key]


def division_completeness(
    repo: DomainRepository, division_id: UUID, start: date, end: date
) -> list[dict[str, Any]]:
    """Check every interval boundary, including future arrivals and membership ends."""
    division = repo.one("group_divisions", id=division_id)
    cls = repo.one("classes", id=division["class_id"])
    year = repo.one("school_years", id=cls["school_year_id"])
    start = max(start, year["starts_on"], division["effective_from"])
    end = min(end, year["ends_on"])
    groups = repo.rows("teaching_groups", division_id=division_id)
    group_ids = {g["id"] for g in groups}
    enrollments = repo.rows("class_enrollments", class_id=cls["id"])
    memberships = [
        m for m in repo.rows("teaching_group_memberships") if m["group_id"] in group_ids
    ]
    boundaries = sorted(
        {start, end}
        | {
            day
            for row in [*enrollments, *memberships]
            for day in (row["valid_from"], row["valid_to"])
            if day is not None and start < day < end
        }
    )
    result = []
    for left, right in zip(boundaries, boundaries[1:], strict=False):
        if left >= right or left < start or right > end:
            continue
        expected = {r["student_id"] for r in enrollments if active_on(r, left)}
        counts = Counter(r["student_id"] for r in memberships if active_on(r, left))
        missing = sorted(expected - counts.keys(), key=str)
        extra = sorted(counts.keys() - expected, key=str)
        duplicate = sorted((s for s, count in counts.items() if count > 1), key=str)
        if missing or extra or duplicate or len(groups) < 2:
            result.append(
                dict(
                    valid_from=left,
                    valid_to=right,
                    missing_student_ids=missing,
                    extra_student_ids=extra,
                    duplicate_student_ids=duplicate,
                    group_count=len(groups),
                )
            )
    return result
