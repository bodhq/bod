"""Scoped read queries for classbook workflows, filtered before pagination."""

from datetime import UTC, date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.users.models import utcnow
from bod_school.audiences import own_students
from bod_school.parent_access import student_scope
from sqlalchemy import Date, and_, cast, exists, false, func, or_, select
from sqlalchemy.sql.elements import ColumnElement


class ClassbookRepository(DomainRepository):
    def has_lesson_conflict(self, data: dict[str, Any]) -> bool:
        entries = self.table("classbook_entries")
        query = select(entries.c.id).where(
            or_(
                entries.c.group_id == data["group_id"],
                entries.c.actual_teacher_id == data["actual_teacher_id"],
            ),
            entries.c.starts_at < instant(data["ends_at"]).astimezone(UTC),
            entries.c.ends_at > instant(data["starts_at"]).astimezone(UTC),
        )
        if data.get("id") is not None:
            query = query.where(entries.c.id != data["id"])
        return self.db.scalar(query.limit(1)) is not None

    def students(self, actor: AccessContext) -> set[UUID]:
        return own_students(self, actor)

    def student_record_scope(
        self, actor: AccessContext, student: Any, entries: Any
    ) -> ColumnElement[bool]:
        groups = self.table("teaching_groups")
        year = (
            select(groups.c.school_year_id)
            .where(groups.c.id == entries.c.group_id)
            .correlate_except(groups)
            .scalar_subquery()
        )
        return student_scope(
            self, actor, student, self.local_day(entries.c.starts_at), year
        )

    def lesson_scope(self, actor: AccessContext) -> ColumnElement[bool]:
        entries = self.table("classbook_entries")
        if "classbook.manage" in actor.permissions:
            return entries.c.id.is_not(None)
        if actor.context_type == "teacher":
            return entries.c.actual_teacher_id == actor.person_id
        participants = self.table("classbook_participants")
        return and_(
            entries.c.status == "signed",
            exists(
                select(1).where(
                    participants.c.classbook_entry_id == entries.c.id,
                    self.student_record_scope(
                        actor, participants.c.student_id, entries
                    ),
                )
            ),
        )

    def lessons(
        self,
        actor: AccessContext,
        offset: int,
        limit: int,
        date_from: date | None,
        date_to: date | None,
    ) -> list[dict[str, Any]]:
        entries = self.table("classbook_entries")
        query = select(entries).where(self.lesson_scope(actor))
        query = self.filter_dates(query, entries, date_from, date_to)
        return [
            dict(row)
            for row in self.db.execute(
                query.order_by(entries.c.starts_at, entries.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    def can_read_lesson(self, actor: AccessContext, entry_id: UUID) -> bool:
        entries = self.table("classbook_entries")
        return (
            self.db.execute(
                select(entries.c.id).where(
                    entries.c.id == entry_id, self.lesson_scope(actor)
                )
            ).first()
            is not None
        )

    def local_day(self, column: Any) -> Any:
        if self.db.get_bind().dialect.name == "postgresql":
            from bod_core.operations.configuration import configuration

            return cast(
                func.timezone(
                    column.table.c.timezone
                    if "timezone" in column.table.c
                    else configuration(self)["timezone"],
                    column,
                ),
                Date,
            )
        return func.school_date(column)

    def filter_dates(
        self,
        query: Any,
        entries: Any,
        date_from: date | None,
        date_to: date | None,
    ) -> Any:
        day = self.local_day(entries.c.starts_at)
        if date_from is not None:
            query = query.where(day >= date_from)
        if date_to is not None:
            query = query.where(day < date_to)
        return query

    def pending_excuse_fields(self, records: Any) -> list[Any]:
        items = self.table("absence_excuse_items")
        requests = self.table("absence_excuse_requests")
        columns = (
            ("request_id", requests.c.id),
            ("pending_item_submitted_at", items.c.submitted_at),
            ("pending_request_created_at", requests.c.created_at),
            ("pending_announced_from", requests.c.announced_from),
            ("pending_announced_to", requests.c.announced_to),
        )
        return [
            select(column)
            .select_from(items.join(requests, requests.c.id == items.c.request_id))
            .where(
                items.c.attendance_record_id == records.c.id,
                items.c.decision == "pending",
                requests.c.status == "open",
            )
            .order_by(requests.c.created_at.desc(), requests.c.id.desc())
            .limit(1)
            .correlate(records)
            .scalar_subquery()
            .label(name)
            for name, column in columns
        ]

    def attendance(
        self,
        student_id: UUID,
        offset: int,
        limit: int,
        date_from: date | None,
        date_to: date | None,
        actor: AccessContext | None = None,
    ) -> list[dict[str, Any]]:
        records, entries = (
            self.table("attendance_records"),
            self.table("classbook_entries"),
        )
        query = (
            select(
                records,
                entries.c.starts_at,
                entries.c.ends_at,
                entries.c.timezone,
                *self.pending_excuse_fields(records),
            )
            .join(entries, entries.c.id == records.c.classbook_entry_id)
            .where(records.c.student_id == student_id, entries.c.status == "signed")
        )
        if actor is not None:
            query = query.where(
                self.student_record_scope(actor, records.c.student_id, entries)
            )
        query = self.filter_dates(query, entries, date_from, date_to)
        return [
            dict(row)
            for row in self.db.execute(
                query.order_by(entries.c.starts_at, records.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    def class_delegation_scope(
        self, actor: AccessContext, classes: Any, *, permission: str
    ) -> ColumnElement[bool]:
        delegations = self.table("classbook_teacher_delegations")
        now = utcnow()
        flag = (
            delegations.c.can_decide
            if permission == "decide"
            else delegations.c.can_view_reason
        )
        return or_(
            classes.c.class_teacher_id == actor.person_id,
            exists(
                select(1)
                .where(
                    delegations.c.class_id == classes.c.id,
                    delegations.c.delegate_id == actor.person_id,
                    delegations.c.starts_at <= now,
                    now < delegations.c.ends_at,
                    delegations.c.revoked_at.is_(None),
                    flag.is_(True),
                )
                .correlate(classes)
            ),
        )

    def record_scope(
        self, actor: AccessContext, *, permission: str
    ) -> ColumnElement[bool]:
        records = self.table("attendance_records")
        if "classbook.manage" in actor.permissions:
            return records.c.id.is_not(None)
        if (
            actor.context_type != "teacher"
            or "attendance.excuse" not in actor.permissions
        ):
            return false()
        entries, groups = self.table("classbook_entries"), self.table("teaching_groups")
        classes, enrollments = self.table("classes"), self.table("class_enrollments")
        day = self.local_day(entries.c.starts_at)
        return exists(
            select(1)
            .select_from(
                entries.join(groups, groups.c.id == entries.c.group_id)
                .join(enrollments, enrollments.c.student_id == records.c.student_id)
                .join(classes, classes.c.id == enrollments.c.class_id)
            )
            .where(
                entries.c.id == records.c.classbook_entry_id,
                self.class_delegation_scope(actor, classes, permission=permission),
                classes.c.school_year_id == groups.c.school_year_id,
                enrollments.c.valid_from <= day,
                or_(enrollments.c.valid_to.is_(None), day < enrollments.c.valid_to),
            )
            .correlate(records)
        )

    def decision_scope(self, actor: AccessContext) -> ColumnElement[bool]:
        return self.record_scope(actor, permission="decide")

    def reason_scope(self, actor: AccessContext) -> ColumnElement[bool]:
        return self.record_scope(actor, permission="reason")

    def lesson_attendance(
        self, actor: AccessContext, entry_id: UUID, student_ids: set[UUID]
    ) -> list[dict[str, Any]]:
        records = self.table("attendance_records")
        query = select(
            records, self.reason_scope(actor).label("_can_view_reason")
        ).where(
            records.c.classbook_entry_id == entry_id,
            records.c.student_id.in_(student_ids),
        )
        result = []
        for row in self.db.execute(query).mappings():
            record = dict(row)
            can_view_reason = record.pop("_can_view_reason")
            if actor.context_type not in {"student", "parent"} and not can_view_reason:
                record["excuse_reason"] = None
            result.append(record)
        return result

    def can_decide(self, actor: AccessContext, record_id: UUID) -> bool:
        records = self.table("attendance_records")
        return (
            self.db.execute(
                select(records.c.id).where(
                    records.c.id == record_id, self.decision_scope(actor)
                )
            ).first()
            is not None
        )

    def can_view_reason(self, actor: AccessContext, record_id: UUID) -> bool:
        records = self.table("attendance_records")
        return (
            self.db.execute(
                select(records.c.id).where(
                    records.c.id == record_id, self.reason_scope(actor)
                )
            ).first()
            is not None
        )

    def can_view_request_reason(self, actor: AccessContext, request_id: UUID) -> bool:
        from datetime import timedelta

        from bod_core.operations.configuration import school_zone
        from bod_school.repository import active_on

        if "classbook.manage" in actor.permissions:
            return True
        if (
            actor.context_type != "teacher"
            or "attendance.excuse" not in actor.permissions
        ):
            return False
        request = self.one("absence_excuse_requests", id=request_id)
        items = self.rows("absence_excuse_items", request_id=request_id)
        if any(
            not self.can_view_reason(actor, row["attendance_record_id"])
            for row in items
        ):
            return False
        if request["announced_from"] is None:
            return bool(items)
        if request["announced_to"] is None:
            return False
        zone = school_zone(self)
        first = instant(request["announced_from"]).astimezone(zone).date()
        last = (
            (instant(request["announced_to"]) - timedelta(microseconds=1))
            .astimezone(zone)
            .date()
        )
        if last < first or (last - first).days > 366:
            return False
        classes = {row["id"]: row for row in self.rows("classes")}
        years = {row["id"]: row for row in self.rows("school_years")}
        now = utcnow()
        delegated = {
            row["class_id"]
            for row in self.rows(
                "classbook_teacher_delegations", delegate_id=actor.person_id
            )
            if row["revoked_at"] is None
            and row["can_view_reason"]
            and instant(row["starts_at"]) <= now < instant(row["ends_at"])
        }
        enrollments = self.rows("class_enrollments", student_id=request["student_id"])
        for offset in range((last - first).days + 1):
            day = first + timedelta(days=offset)
            if not any(
                active_on(row, day)
                and (
                    classes[row["class_id"]]["class_teacher_id"] == actor.person_id
                    or row["class_id"] in delegated
                )
                and years[classes[row["class_id"]]["school_year_id"]]["starts_on"]
                <= day
                < years[classes[row["class_id"]]["school_year_id"]]["ends_on"]
                for row in enrollments
            ):
                return False
        return True

    def attendance_review(
        self,
        actor: AccessContext,
        offset: int,
        limit: int,
        date_from: date,
        date_to: date,
    ) -> list[dict[str, Any]]:
        records, entries = (
            self.table("attendance_records"),
            self.table("classbook_entries"),
        )
        subjects, groups = self.table("subjects"), self.table("teaching_groups")
        users = self.table("people")
        items, requests = (
            self.table("absence_excuse_items"),
            self.table("absence_excuse_requests"),
        )
        latest = (
            select(items.c.decision)
            .join(requests, requests.c.id == items.c.request_id)
            .where(
                items.c.attendance_record_id == records.c.id,
                requests.c.status != "withdrawn",
            )
            .order_by(requests.c.created_at.desc(), requests.c.id.desc())
            .limit(1)
            .correlate(records)
        )
        query = (
            select(
                records,
                entries.c.starts_at,
                entries.c.ends_at,
                entries.c.timezone,
                entries.c.group_id,
                subjects.c.name.label("subject_name"),
                groups.c.name.label("group_name"),
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
                latest.scalar_subquery().label("latest_decision"),
                self.reason_scope(actor).label("_can_view_reason"),
                self.decision_scope(actor).label("_can_decide"),
                *self.pending_excuse_fields(records),
            )
            .select_from(records)
            .join(entries, entries.c.id == records.c.classbook_entry_id)
            .join(subjects, subjects.c.id == entries.c.subject_id)
            .join(groups, groups.c.id == entries.c.group_id)
            .join(users, users.c.id == records.c.student_id)
            .where(
                records.c.status != "present",
                entries.c.status == "signed",
                or_(self.decision_scope(actor), self.reason_scope(actor)),
            )
        )
        query = self.filter_dates(query, entries, date_from, date_to)
        return [
            dict(row)
            for row in self.db.execute(
                query.order_by(entries.c.starts_at, records.c.student_id, records.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    def has_pending_excuse(self, record_id: UUID) -> bool:
        items, requests = (
            self.table("absence_excuse_items"),
            self.table("absence_excuse_requests"),
        )
        return (
            self.db.execute(
                select(items.c.request_id)
                .join(requests, requests.c.id == items.c.request_id)
                .where(
                    items.c.attendance_record_id == record_id,
                    items.c.decision == "pending",
                    requests.c.status == "open",
                )
                .limit(1)
            ).first()
            is not None
        )

    def notice_scope(
        self, actor: AccessContext, *, permission: str = "reason"
    ) -> ColumnElement[bool]:
        from datetime import timedelta

        from bod_core.operations.configuration import configuration

        requests = self.table("absence_excuse_requests")
        if "classbook.manage" in actor.permissions:
            return requests.c.id.is_not(None)
        if (
            actor.context_type != "teacher"
            or "attendance.excuse" not in actor.permissions
        ):
            return false()
        enrollments, classes, years = (
            self.table(name)
            for name in ("class_enrollments", "classes", "school_years")
        )
        day = self.local_day(requests.c.announced_from)
        end_instant = requests.c.announced_to - timedelta(microseconds=1)
        last_day: Any
        if self.db.get_bind().dialect.name == "postgresql":
            last_day = cast(
                func.timezone(configuration(self)["timezone"], end_instant), Date
            )
        else:
            last_day = func.school_date(end_instant)
        return exists(
            select(1)
            .select_from(
                enrollments.join(classes, classes.c.id == enrollments.c.class_id).join(
                    years, years.c.id == classes.c.school_year_id
                )
            )
            .where(
                requests.c.announced_from.is_not(None),
                requests.c.announced_to.is_not(None),
                enrollments.c.student_id == requests.c.student_id,
                self.class_delegation_scope(actor, classes, permission=permission),
                enrollments.c.valid_from <= day,
                or_(
                    enrollments.c.valid_to.is_(None), last_day < enrollments.c.valid_to
                ),
                years.c.starts_on <= day,
                last_day < years.c.ends_on,
            )
            .correlate(requests)
        )

    def can_read_notice(self, actor: AccessContext, request_id: UUID) -> bool:
        requests = self.table("absence_excuse_requests")
        return (
            self.db.execute(
                select(requests.c.id).where(
                    requests.c.id == request_id, self.notice_scope(actor)
                )
            ).first()
            is not None
        )

    def can_decide_notice(self, actor: AccessContext, request_id: UUID) -> bool:
        requests = self.table("absence_excuse_requests")
        return (
            self.db.execute(
                select(requests.c.id).where(
                    requests.c.id == request_id,
                    self.notice_scope(actor, permission="decide"),
                )
            ).first()
            is not None
        )

    def requests(
        self,
        actor: AccessContext,
        offset: int,
        limit: int,
        *,
        inbox: bool = False,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        requests = self.table("absence_excuse_requests")
        query = select(requests)
        if inbox:
            items, records, entries = (
                self.table("absence_excuse_items"),
                self.table("attendance_records"),
                self.table("classbook_entries"),
            )
            # Aggregate only actionable pending items, never the whole request.
            summary = (
                select(
                    items.c.request_id,
                    func.count().label("pending_count"),
                    func.min(entries.c.starts_at).label("starts_at"),
                    func.max(entries.c.ends_at).label("ends_at"),
                )
                .select_from(
                    items.join(
                        records, records.c.id == items.c.attendance_record_id
                    ).join(entries, entries.c.id == records.c.classbook_entry_id)
                )
                .where(
                    items.c.decision == "pending",
                    or_(self.decision_scope(actor), self.reason_scope(actor)),
                )
                .group_by(items.c.request_id)
                .subquery()
            )
            query = (
                query.outerjoin(summary, summary.c.request_id == requests.c.id)
                .add_columns(
                    func.coalesce(summary.c.pending_count, 0).label("pending_count"),
                    func.coalesce(summary.c.starts_at, requests.c.announced_from).label(
                        "starts_at"
                    ),
                    func.coalesce(summary.c.ends_at, requests.c.announced_to).label(
                        "ends_at"
                    ),
                )
                .where(
                    requests.c.status == "open",
                    or_(
                        summary.c.request_id.is_not(None),
                        self.notice_scope(actor),
                        self.notice_scope(actor, permission="decide"),
                    ),
                )
            )
        else:
            items, records, entries = (
                self.table(n)
                for n in (
                    "absence_excuse_items",
                    "attendance_records",
                    "classbook_entries",
                )
            )
            visible_item = exists(
                select(1)
                .select_from(
                    items.join(
                        records, records.c.id == items.c.attendance_record_id
                    ).join(entries, entries.c.id == records.c.classbook_entry_id)
                )
                .where(
                    items.c.request_id == requests.c.id,
                    self.student_record_scope(actor, records.c.student_id, entries),
                )
                .correlate(requests)
            )
            years = self.table("school_years")
            day = self.local_day(requests.c.announced_from)
            year = (
                select(years.c.id)
                .where(years.c.starts_on <= day, day < years.c.ends_on)
                .correlate_except(years)
                .scalar_subquery()
            )
            visible_notice = and_(
                requests.c.announced_from.is_not(None),
                student_scope(self, actor, requests.c.student_id, day, year),
            )
            query = query.where(or_(visible_item, visible_notice))
        if status is not None:
            query = query.where(requests.c.status == status)
        if not inbox and actor.context_type == "parent":
            from .resources import RESOURCES
            from .service import ClassbookDomainService

            current = ClassbookDomainService(self.db, RESOURCES[0])
            visible = []
            skipped = 0
            # cely pozadavek musi mit opravneny rozsah pred strankovanim
            with self.db.execute(
                query.order_by(requests.c.created_at, requests.c.id).execution_options(
                    yield_per=100
                )
            ) as result:
                for mapping in result.mappings():
                    row = dict(mapping)
                    if not current.owns_request(actor, row):
                        continue
                    if skipped < offset:
                        skipped += 1
                        continue
                    visible.append(row)
                    if len(visible) >= limit:
                        break
            return visible
        return [
            dict(row)
            for row in self.db.execute(
                query.order_by(requests.c.created_at, requests.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
