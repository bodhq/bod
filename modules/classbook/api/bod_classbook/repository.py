"""Scoped read queries for classbook workflows, filtered before pagination."""

from datetime import UTC, date
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from sqlalchemy import Date, and_, cast, exists, false, func, or_, select
from sqlalchemy.sql.elements import ColumnElement


class ClassbookRepository(DomainRepository):
    def has_lesson_conflict(self, data: dict[str, Any]) -> bool:
        entries = self.table("classbook_entries")
        return (
            self.db.execute(
                select(entries.c.id)
                .where(
                    or_(
                        entries.c.group_id == data["group_id"],
                        entries.c.actual_teacher_id == data["actual_teacher_id"],
                    ),
                    entries.c.starts_at < data["ends_at"].astimezone(UTC),
                    entries.c.ends_at > data["starts_at"].astimezone(UTC),
                )
                .limit(1)
            ).first()
            is not None
        )

    def students(self, actor: AccessContext) -> set[UUID]:
        if actor.context_type == "student":
            return {actor.user.id}
        if actor.context_type == "parent":
            return {
                row["student_id"]
                for row in self.rows("parent_students", parent_id=actor.user.id)
            }
        return set()

    def lesson_scope(self, actor: AccessContext) -> ColumnElement[bool]:
        entries = self.table("classbook_entries")
        if "classbook.manage" in actor.permissions:
            return entries.c.id.is_not(None)
        if actor.context_type == "teacher":
            return entries.c.actual_teacher_id == actor.user.id
        participants = self.table("classbook_participants")
        return and_(
            entries.c.status == "signed",
            exists(
                select(1).where(
                    participants.c.classbook_entry_id == entries.c.id,
                    participants.c.student_id.in_(self.students(actor)),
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
            return cast(func.timezone("Europe/Prague", column), Date)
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

    def attendance(
        self,
        student_id: UUID,
        offset: int,
        limit: int,
        date_from: date | None,
        date_to: date | None,
    ) -> list[dict[str, Any]]:
        records, entries = (
            self.table("attendance_records"),
            self.table("classbook_entries"),
        )
        query = (
            select(records)
            .join(entries, entries.c.id == records.c.classbook_entry_id)
            .where(records.c.student_id == student_id, entries.c.status == "signed")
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

    def decision_scope(self, actor: AccessContext) -> ColumnElement[bool]:
        records = self.table("attendance_records")
        if "classbook.manage" in actor.permissions:
            return records.c.id.is_not(None)
        if actor.context_type != "teacher":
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
                classes.c.class_teacher_id == actor.user.id,
                classes.c.school_year_id == groups.c.school_year_id,
                enrollments.c.valid_from <= day,
                or_(enrollments.c.valid_to.is_(None), day < enrollments.c.valid_to),
            )
            .correlate(records)
        )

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
        users = self.table("users")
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
        request_id = (
            select(requests.c.id)
            .join(items, items.c.request_id == requests.c.id)
            .where(
                items.c.attendance_record_id == records.c.id,
                requests.c.status == "open",
                items.c.decision == "pending",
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
                entries.c.group_id,
                subjects.c.name.label("subject_name"),
                groups.c.name.label("group_name"),
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
                latest.scalar_subquery().label("latest_decision"),
                request_id.scalar_subquery().label("request_id"),
            )
            .select_from(records)
            .join(entries, entries.c.id == records.c.classbook_entry_id)
            .join(subjects, subjects.c.id == entries.c.subject_id)
            .join(groups, groups.c.id == entries.c.group_id)
            .join(users, users.c.id == records.c.student_id)
            .where(
                records.c.status != "present",
                entries.c.status == "signed",
                self.decision_scope(actor),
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
                .where(items.c.decision == "pending", self.decision_scope(actor))
                .group_by(items.c.request_id)
                .subquery()
            )
            query = (
                query.join(summary, summary.c.request_id == requests.c.id)
                .add_columns(
                    summary.c.pending_count, summary.c.starts_at, summary.c.ends_at
                )
                .where(requests.c.status == "open")
            )
        else:
            query = query.where(requests.c.student_id.in_(self.students(actor)))
        if status is not None:
            query = query.where(requests.c.status == status)
        return [
            dict(row)
            for row in self.db.execute(
                query.order_by(requests.c.created_at, requests.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
