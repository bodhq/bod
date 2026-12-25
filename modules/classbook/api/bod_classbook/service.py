from datetime import date
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.service import DomainService, authorize, conflict, instant, require
from bod_core.users.models import utcnow
from bod_school.repository import group_students
from bod_timetable.repository import (
    effective_occurrence_entry,
    resolved_lessons,
    retired_occurrence_lesson,
)
from pydantic import BaseModel

from .models import (
    AbsenceExcuseItems,
    AbsenceExcuseRequests,
    AttendanceRecords,
    ClassbookEntries,
    ClassbookParticipants,
)
from .schemas import AttendanceResolutionBatch


class ClassbookDomainService(DomainService):
    def lock_mutation(self, data: dict[str, Any]) -> None:
        name = self.resource.name
        if name == "classbook_entries":
            require(
                not (data.get("lesson_occurrence_id") and data.get("extra_lesson_id")),
                "Zápis může být navázán pouze na jednu konkrétní hodinu.",
                reason="classbook_multiple_lesson_sources",
            )
            if data.get("id"):
                self.repo.lock_records("entry:" + str(data["id"]))
            else:
                self.repo.lock_records(
                    "teacher:" + str(data["actual_teacher_id"]),
                    "group:" + str(data["group_id"]),
                )
        elif name in {"classbook_participants", "attendance_records"}:
            self.repo.lock_records("entry:" + str(data["classbook_entry_id"]))
        elif name == "absence_excuse_requests":
            self.repo.lock_records("student:" + str(data["student_id"]))
        elif name == "absence_excuse_items":
            request = self.repo.one("absence_excuse_requests", id=data["request_id"])
            self.repo.lock_records("student:" + str(request["student_id"]))

    def owns_student(
        self,
        actor: AccessContext,
        student_id: Any,
        *,
        day: date | None = None,
        school_year_id: Any = None,
        purpose: str = "read",
    ) -> bool:
        if actor.context_type == "student":
            return actor.person_id == student_id  # type: ignore[no-any-return]
        if actor.context_type != "parent":
            return False
        from bod_school.parent_access import ParentAccessSnapshot

        return student_id in ParentAccessSnapshot(self.repo, actor.person_id).students(
            day=day,
            school_year_id=school_year_id,
            purpose="request_excuse" if purpose == "request_excuse" else "read",
        )

    def owns_student_lesson(
        self,
        actor: AccessContext,
        student_id: Any,
        lesson: dict[str, Any],
        purpose: str = "read",
    ) -> bool:
        return self.owns_student(
            actor,
            student_id,
            day=instant(lesson["starts_at"])
            .astimezone(ZoneInfo(lesson["timezone"]))
            .date(),
            school_year_id=self.repo.one("teaching_groups", id=lesson["group_id"])[
                "school_year_id"
            ],
            purpose=purpose,
        )

    def owns_request(
        self, actor: AccessContext, request: dict[str, Any], purpose: str = "read"
    ) -> bool:
        if not self.owns_student(actor, request["student_id"], purpose=purpose):
            return False
        from datetime import timedelta

        from bod_core.operations.configuration import school_zone
        from bod_school.parent_access import ParentAccessSnapshot

        if actor.context_type == "parent" and request.get("announced_from"):
            access = ParentAccessSnapshot(self.repo, actor.person_id)
            first = (
                instant(request["announced_from"])
                .astimezone(school_zone(self.repo))
                .date()
            )
            last = (
                (instant(request["announced_to"]) - timedelta(microseconds=1))
                .astimezone(school_zone(self.repo))
                .date()
            )
            years = self.repo.rows("school_years")
            for n in range((last - first).days + 1):
                day = first + timedelta(days=n)
                year = next(
                    (y["id"] for y in years if y["starts_on"] <= day < y["ends_on"]),
                    None,
                )
                if request["student_id"] not in access.students(
                    day=day,
                    school_year_id=year,
                    purpose="request_excuse" if purpose == "request_excuse" else "read",
                ):
                    return False
        for item in self.repo.rows("absence_excuse_items", request_id=request["id"]):
            record = self.repo.one(
                "attendance_records", id=item["attendance_record_id"]
            )
            lesson = self.repo.one("classbook_entries", id=record["classbook_entry_id"])
            if not self.owns_student_lesson(
                actor, request["student_id"], lesson, purpose
            ):
                return False
        return True

    def owns_lesson(self, actor: AccessContext, lesson: dict[str, Any]) -> None:
        authorize(
            "classbook.manage" in actor.permissions
            or (
                actor.context_type == "teacher"
                and lesson["actual_teacher_id"] == actor.person_id
            ),
            "Výuku může měnit pouze její učitel nebo správce třídnice.",
        )

    def signed_guard(self, actor: AccessContext, lesson: dict[str, Any]) -> None:
        self.owns_lesson(actor, lesson)
        if lesson["status"] == "signed":
            self.access.require(actor, "classbook.correct")

    def validate(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        super().validate(data, old, actor)
        name = self.resource.name
        if name == "classbook_entries":
            if old is None:
                from bod_core.operations.configuration import configuration

                data["timezone"] = configuration(self.repo)["timezone"]
                if data.get("lesson_occurrence_id"):
                    occurrence = self.repo.one(
                        "lesson_occurrences", id=data["lesson_occurrence_id"]
                    )
                    entry = effective_occurrence_entry(self.repo, occurrence)
                    version = self.repo.one(
                        "timetable_versions", id=entry["timetable_version_id"]
                    )
                    data["timezone"] = self.repo.one(
                        "teaching_plans", id=version["teaching_plan_id"]
                    )["timezone"]
            self.owns_lesson(actor, data)
            if old:
                require(
                    data.get("expected_updated_at") is not None,
                    "Pošli expected_updated_at z načteného zápisu.",
                )
                conflict(
                    instant(data["expected_updated_at"]) != instant(old["updated_at"]),
                    "Zápis mezitím upravil jiný uživatel. Načti aktuální verzi.",
                )
                self.signed_guard(actor, old)
                if old["status"] == "signed":
                    require(
                        bool((data.get("correction_reason") or "").strip()),
                        "Oprava podepsaného zápisu vyžaduje důvod.",
                    )
                    self.access.repo.audit(
                        actor,
                        "classbook.corrected",
                        "classbook_entries",
                        str(old["id"]),
                        after={"reason": data["correction_reason"]},
                    )
                for key in (
                    "lesson_occurrence_id",
                    "extra_lesson_id",
                    "group_id",
                    "subject_id",
                    "starts_at",
                    "ends_at",
                ):
                    require(
                        data[key] == old[key], "Identita a termín zápisu jsou neměnné."
                    )
                require(
                    data["status"] == old["status"], "Použij akci podepsání zápisu."
                )
            else:
                require(
                    data.get("status", "draft") == "draft",
                    "Nový zápis začíná jako návrh.",
                )
            if old is None or old["actual_teacher_id"] != data["actual_teacher_id"]:
                self.user_role(data["actual_teacher_id"], "teacher")
            group = self.repo.one("teaching_groups", id=data["group_id"])
            year = self.repo.one("school_years", id=group["school_year_id"])
            day = (
                instant(data["starts_at"]).astimezone(ZoneInfo(data["timezone"])).date()
            )
            require(
                year["starts_on"] <= day < year["ends_on"],
                "Výuka je mimo školní rok skupiny.",
            )
            require(
                instant(data["ends_at"]).astimezone(ZoneInfo(data["timezone"])).date()
                == day,
                "Výuka musí začít i skončit ve stejný školní den.",
            )
            if not old or old["actual_teacher_id"] != data["actual_teacher_id"]:
                from .repository import ClassbookRepository

                if old:
                    self.repo.lock_records("teacher:" + str(data["actual_teacher_id"]))
                conflict(
                    ClassbookRepository(self.repo.db).has_lesson_conflict(data),
                    "Výuka koliduje s již uloženým zápisem učitele nebo skupiny.",
                )
            if (
                not old
                and not data.get("lesson_occurrence_id")
                and not data.get("extra_lesson_id")
            ):
                authorize(
                    "classbook.manage" in actor.permissions
                    or bool(
                        self.repo.rows(
                            "teaching_assignments",
                            group_id=data["group_id"],
                            teacher_id=actor.person_id,
                            subject_id=data["subject_id"],
                        )
                    ),
                    "Mimořádnou výuku lze zapsat pouze pro vlastní předmět a skupinu.",
                )
            if not old and data.get("extra_lesson_id"):
                extra = self.repo.one(
                    "timetable_extra_lessons", id=data["extra_lesson_id"]
                )
                require(
                    extra["status"] == "published",
                    "Zápis vyžaduje zveřejněnou mimořádnou výuku.",
                    reason="classbook_extra_lesson_not_published",
                )
                require(
                    instant(extra["starts_at"]) <= utcnow(),
                    "Mimořádná výuka ještě nezačala.",
                    reason="classbook_extra_lesson_not_started",
                )
                require(
                    all(
                        data.get(field) == extra[source]
                        for field, source in (
                            ("group_id", "group_id"),
                            ("subject_id", "subject_id"),
                            ("actual_teacher_id", "teacher_id"),
                            ("actual_room_id", "room_id"),
                        )
                    )
                    and instant(data["starts_at"]) == instant(extra["starts_at"])
                    and instant(data["ends_at"]) == instant(extra["ends_at"]),
                    "Zápis neodpovídá zveřejněné mimořádné výuce.",
                    reason="classbook_extra_lesson_mismatch",
                )
            if not old and data.get("lesson_occurrence_id"):
                occurrence = self.repo.one(
                    "lesson_occurrences", id=data["lesson_occurrence_id"]
                )
                lesson = next(
                    (
                        r
                        for r in resolved_lessons(self.repo)
                        if r["lesson_occurrence_id"] == occurrence["id"]
                    ),
                    None,
                )
                if lesson is None:
                    retired = self.repo.rows(
                        "timetable_occurrence_retirements",
                        lesson_occurrence_id=occurrence["id"],
                    )
                    if retired:
                        historical = retired_occurrence_lesson(self.repo, retired[0])
                        if (
                            historical
                            and historical["change_type"] != "cancelled"
                            and instant(historical["ends_at"])
                            <= instant(retired[0]["retired_at"])
                        ):
                            lesson = historical
                require(
                    lesson is not None,
                    "Zrušená hodina nemůže mít zápis skutečné výuky.",
                )
                assert lesson is not None
                for key, expected in (
                    ("group_id", "group_id"),
                    ("subject_id", "subject_id"),
                    ("actual_teacher_id", "teacher_id"),
                    ("actual_room_id", "room_id"),
                ):
                    require(
                        data.get(key) == lesson[expected],
                        "Zápis neodpovídá konkrétní hodině a suplování.",
                    )
                require(
                    instant(data["starts_at"]) == lesson["starts_at"]
                    and instant(data["ends_at"]) == lesson["ends_at"],
                    "Termín zápisu neodpovídá výuce.",
                )
        elif name in {"classbook_participants", "attendance_records"}:
            lesson = self.repo.one("classbook_entries", id=data["classbook_entry_id"])
            self.signed_guard(actor, lesson)
            if old:
                require(
                    data["classbook_entry_id"] == old["classbook_entry_id"]
                    and data["student_id"] == old["student_id"],
                    "Identita docházky je neměnná.",
                )
            if name == "classbook_participants":
                self.user_role(data["student_id"], "student")
            else:
                self.repo.one(
                    "classbook_participants",
                    classbook_entry_id=lesson["id"],
                    student_id=data["student_id"],
                )
                if data["status"] == "absent" and data.get("missed_minutes") is None:
                    data["missed_minutes"] = int(
                        (
                            instant(lesson["ends_at"]) - instant(lesson["starts_at"])
                        ).total_seconds()
                        / 60
                    )
                self.validate_attendance(data, lesson)
                if old and (old["is_excused"] or old.get("unexcused_at")):
                    require(
                        data["status"] == old["status"]
                        and data.get("missed_minutes") == old["missed_minutes"]
                        and data.get("late_minutes") == old["late_minutes"],
                        "Vyřešenou absenci nelze přepsat běžnou změnou docházky.",
                    )
        elif name == "absence_excuse_requests":
            require(
                data.get("status", "open") == "open",
                "Použij akci uzavření nebo stažení žádosti.",
            )
            require(
                data["requested_by"] == actor.user.id,
                "Žadatel musí být přihlášený uživatel.",
            )
            require(
                self.owns_student(actor, data["student_id"], purpose="request_excuse")
                or "classbook.manage" in actor.permissions,
                "Žadatel nemá přístup k žákovi.",
            )
            if old:
                authorize(
                    self.owns_request(actor, old, "request_excuse")
                    or "classbook.manage" in actor.permissions,
                    "Pověření nepokrývá všechny záznamy žádosti.",
                )
                conflict(old["status"] != "open", "Žádost už je uzavřená.")
                conflict(
                    any(
                        item["decision"] != "pending"
                        for item in self.repo.rows(
                            "absence_excuse_items", request_id=old["id"]
                        )
                    ),
                    "Důvod žádosti s rozhodnutými položkami již nelze měnit.",
                )
                require(
                    old["student_id"] == data["student_id"]
                    and old["requested_by"] == data["requested_by"],
                    "Identita žádosti je neměnná.",
                )
        elif name == "absence_excuse_items":
            request = self.repo.one("absence_excuse_requests", id=data["request_id"])
            require(request["status"] == "open", "Žádost už je uzavřená.")
            attendance = self.repo.one(
                "attendance_records", id=data["attendance_record_id"]
            )
            require(
                attendance["student_id"] == request["student_id"]
                and attendance["status"] != "present",
                "Položka musí odkazovat na absenci žáka žádosti.",
            )
            if (
                "classbook.manage" not in actor.permissions
                and request["requested_by"] == actor.user.id
            ):
                lesson = self.repo.one(
                    "classbook_entries", id=attendance["classbook_entry_id"]
                )
                authorize(
                    self.owns_student_lesson(
                        actor, request["student_id"], lesson, purpose="request_excuse"
                    ),
                    "Pověření nepovoluje omlouvat tuto hodinu.",
                )
            if old:
                conflict(
                    old["decision"] != "pending",
                    "O rozhodnuté položce nelze měnit poznámku běžným PATCH.",
                )

    def validate_attendance(self, data: dict[str, Any], lesson: dict[str, Any]) -> None:
        duration = (
            instant(lesson["ends_at"]) - instant(lesson["starts_at"])
        ).total_seconds() / 60
        late, missed = data.get("late_minutes") or 0, data.get("missed_minutes") or 0
        require(
            0 <= late <= duration and 0 <= missed <= duration,
            "Neplatný počet minut docházky.",
        )
        require(
            (data["status"] == "late" and late > 0)
            or (data["status"] != "late" and late == 0),
            "Neplatný počet minut zpoždění.",
        )
        require(
            data["status"] != "present" or missed == 0,
            "Přítomný žák nemá zameškané minuty.",
        )
        require(
            data["status"] != "released_early" or missed > 0,
            "Předčasný odchod vyžaduje zameškané minuty.",
        )
        require(
            data["status"] != "absent" or missed == duration,
            "Celá absence musí odpovídat délce výuky.",
        )
        require(
            data["status"] != "late" or missed == 0,
            "Zpoždění eviduj pouze ve zpožděných minutách.",
        )

    def validate_delete(self, old: dict[str, Any], actor: AccessContext) -> None:
        if self.resource.name in {"absence_excuse_requests", "absence_excuse_items"}:
            conflict(
                True, "Žádosti a rozhodnutí tvoří historii; použij stažení žádosti."
            )
        if self.resource.name == "classbook_entries":
            self.signed_guard(actor, old)
            conflict(old["status"] == "signed", "Podepsaný zápis nelze odstranit.")
            conflict(
                bool(
                    self.repo.rows("attendance_records", classbook_entry_id=old["id"])
                ),
                "Zápis má docházku a nelze jej odstranit.",
            )
            for row in self.repo.rows(
                "classbook_participants", classbook_entry_id=old["id"]
            ):
                participant = self.repo.entity(
                    ClassbookParticipants,
                    {
                        "classbook_entry_id": old["id"],
                        "student_id": row["student_id"],
                    },
                )
                self.repo.remove(participant)
            self.repo.flush()
        else:
            lesson = self.repo.one("classbook_entries", id=old["classbook_entry_id"])
            self.signed_guard(actor, lesson)
            if self.resource.name == "attendance_records":
                conflict(
                    old["is_excused"] or bool(old.get("unexcused_at")),
                    "Vyřešenou docházku nelze odstranit.",
                )

    def after_write(
        self,
        data: dict[str, Any] | None,
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        if self.resource.name == "classbook_entries" and data and old is None:
            day = (
                instant(data["starts_at"]).astimezone(ZoneInfo(data["timezone"])).date()
            )
            for student in group_students(self.repo, data["group_id"], day):
                self.repo.add(
                    ClassbookParticipants(
                        classbook_entry_id=data["id"], student_id=student
                    )
                )
            self.repo.flush()

    def sign(self, actor: AccessContext, entry_id: Any) -> Any:
        def action(fresh: AccessContext) -> Any:
            self.repo.lock_records("entry:" + str(entry_id))
            entity = self.repo.entity(ClassbookEntries, {"id": entry_id})
            old = entity.model_dump()
            self.owns_lesson(fresh, old)
            require(
                old["status"] == "draft" and bool((old["topic"] or "").strip()),
                "Podpis vyžaduje návrh s tématem.",
            )
            entity.status, entity.signed_by, entity.signed_at = (
                "signed",
                fresh.user.id,
                utcnow(),
            )
            self.touch(entity, fresh)
            self.repo.flush()
            from .absence_notices import link_notices

            link_notices(self, fresh, entity.id)
            self.audit(fresh, entity, "updated", old)
            return entity

        return self.transaction(actor, "classbook.write", action)

    def mark(
        self,
        actor: AccessContext,
        entry_id: Any,
        payload: BaseModel,
        *,
        _actor: AccessContext | None = None,
    ) -> Any:
        from .repository import ClassbookRepository
        from .resources import RESOURCES

        # spolecna validace overuje ucitele hodiny a ucast zaka
        data = payload.model_dump()
        data["classbook_entry_id"] = entry_id
        resource = next(r for r in RESOURCES if r.name == "attendance_records")
        service = ClassbookDomainService(self.repo.db, resource)

        def action(fresh: AccessContext) -> Any:
            self.repo.lock_records("entry:" + str(entry_id))
            rows = self.repo.rows(
                "attendance_records",
                classbook_entry_id=entry_id,
                student_id=data["student_id"],
            )
            if rows:
                entity = self.repo.entity(AttendanceRecords, {"id": rows[0]["id"]})
                old = entity.model_dump()
                merged = old | data
                service.validate(merged, old, fresh)
                for key, value in merged.items():
                    setattr(entity, key, value)
                service.touch(entity, fresh)
                operation = "updated"
            else:
                service.validate(data, None, fresh)
                entity = AttendanceRecords.model_validate(
                    data | {"recorded_by": fresh.user.id}
                )
                self.repo.add(entity)
                old, operation = None, "created"
            self.repo.flush()
            from .absence_notices import link_notices

            link_notices(self, fresh, entry_id)
            service.audit(fresh, entity, operation, old)
            if entity.excuse_reason is not None and not ClassbookRepository(
                self.repo.db
            ).can_view_reason(fresh, entity.id):
                return entity.model_dump() | {"excuse_reason": None}
            return entity

        if _actor is not None:
            return action(_actor)
        return self.transaction(actor, "attendance.mark", action)

    def mark_many(
        self,
        actor: AccessContext,
        entry_id: Any,
        payloads: list[BaseModel],
    ) -> list[Any]:
        students = [payload.model_dump()["student_id"] for payload in payloads]
        require(len(students) == len(set(students)), "Žák je v dávce vícekrát.")

        def action(fresh: AccessContext) -> list[Any]:
            return [
                self.mark(actor, entry_id, payload, _actor=fresh)
                for payload in payloads
            ]

        return self.transaction(actor, "attendance.mark", action)

    def submitted_request(
        self, actor: AccessContext, student_id: UUID, request_id: UUID
    ) -> dict[str, Any]:
        from .schemas import AbsenceExcuseRequestsRead

        request = self.repo.one(
            "absence_excuse_requests",
            id=request_id,
            requested_by=actor.user.id,
            student_id=student_id,
        )
        return AbsenceExcuseRequestsRead.model_validate(request).model_dump(mode="json")

    def request_excuse(
        self,
        actor: AccessContext,
        student_id: Any,
        reason: str,
        record_ids: list[Any],
        command_id: UUID | None = None,
    ) -> Any:
        def action(fresh: AccessContext) -> Any:
            self.repo.lock_records("student:" + str(student_id))
            require(
                self.owns_student(fresh, student_id, purpose="request_excuse"),
                "Žádost může podat žák nebo jeho rodič.",
            )
            require(
                len(set(record_ids)) == len(record_ids) and bool(record_ids),
                "Seznam absencí je prázdný nebo duplicitní.",
            )
            for record_id in record_ids:
                attendance = self.repo.one("attendance_records", id=record_id)
                lesson = self.repo.one(
                    "classbook_entries", id=attendance["classbook_entry_id"]
                )
                authorize(
                    attendance["student_id"] == student_id
                    and self.owns_student_lesson(
                        fresh, student_id, lesson, purpose="request_excuse"
                    ),
                    "Pověření nepovoluje omlouvat tuto hodinu.",
                )

            def apply() -> Any:
                entity = AbsenceExcuseRequests(
                    student_id=student_id, requested_by=fresh.user.id, reason=reason
                )
                self.repo.add(entity)
                self.repo.flush()
                for record_id in record_ids:
                    attendance = self.repo.one("attendance_records", id=record_id)
                    lesson = self.repo.one(
                        "classbook_entries", id=attendance["classbook_entry_id"]
                    )
                    authorize(
                        self.owns_student_lesson(
                            fresh, student_id, lesson, purpose="request_excuse"
                        ),
                        "Pověření nepovoluje omlouvat tuto hodinu.",
                    )
                    require(
                        lesson["status"] == "signed",
                        "Žádost vyžaduje docházku z podepsané hodiny.",
                    )
                    require(
                        attendance["student_id"] == student_id
                        and attendance["status"] != "present"
                        and not attendance["is_excused"],
                        "Požadována je neomluvená absence daného žáka.",
                    )
                    pending = self.repo.rows(
                        "absence_excuse_items", attendance_record_id=record_id
                    )
                    conflict(
                        any(
                            i["decision"] == "pending"
                            and self.repo.one(
                                "absence_excuse_requests", id=i["request_id"]
                            )["status"]
                            == "open"
                            for i in pending
                        ),
                        "Absence už má otevřenou žádost.",
                    )
                    self.repo.add(
                        AbsenceExcuseItems(
                            request_id=entity.id, attendance_record_id=record_id
                        )
                    )
                self.repo.flush()
                self.audit(fresh, entity, "created", None)
                return entity

            if command_id is None:
                return apply()
            from bod_core.operations.schemas import IdempotentCommand
            from bod_core.operations.service import execute

            class SubmissionCommand(IdempotentCommand):
                student_id: UUID
                reason: str
                attendance_record_ids: list[UUID]

            payload = SubmissionCommand(
                command_id=command_id,
                student_id=student_id,
                reason=reason,
                attendance_record_ids=record_ids,
            )
            result = execute(
                self.repo,
                fresh,
                payload,
                "classbook.excuse_submit",
                student_id,
                lambda: {"id": str(apply().id)},
            )
            return self.submitted_request(fresh, student_id, UUID(result["id"]))

        return self.transaction(actor, "attendance.request", action)

    def decide(
        self,
        actor: AccessContext,
        request_id: Any,
        record_id: Any,
        decision: str,
        note: str | None,
        command_id: UUID | None = None,
    ) -> Any:
        return self.decide_many(
            actor, request_id, [record_id], decision, note, command_id
        )[0]

    def decide_many(
        self,
        actor: AccessContext,
        request_id: Any,
        record_ids: list[Any],
        decision: str,
        note: str | None,
        command_id: UUID | None = None,
    ) -> list[Any]:
        from .repository import ClassbookRepository
        from .resources import RESOURCES

        require(
            1 <= len(record_ids) <= 100 and len(record_ids) == len(set(record_ids)),
            "Dávka musí obsahovat 1–100 unikátních absencí.",
        )
        require(decision in {"approved", "rejected"}, "Neplatné rozhodnutí.")

        def apply(fresh: AccessContext) -> list[Any]:
            request_data = self.repo.one("absence_excuse_requests", id=request_id)
            records = [
                self.repo.one("attendance_records", id=record_id)
                for record_id in record_ids
            ]
            # Acquire the complete lock set in the same order as single decisions.
            # This also serializes decisions with withdrawal and attendance edits.
            self.repo.lock_records(
                "student:" + str(request_data["student_id"]),
                *("entry:" + str(record["classbook_entry_id"]) for record in records),
            )
            request = self.repo.entity(AbsenceExcuseRequests, {"id": request_id})
            require(request.status == "open", "Žádost už je uzavřená.")
            repo = ClassbookRepository(self.repo.db)
            pending = []
            # Validate the entire batch before changing any item.
            for record_id in record_ids:
                item = self.repo.entity(
                    AbsenceExcuseItems,
                    {"request_id": request_id, "attendance_record_id": record_id},
                )
                conflict(item.decision != "pending", "Položka už má rozhodnutí.")
                record = self.repo.entity(AttendanceRecords, {"id": record_id})
                authorize(
                    repo.can_decide(fresh, record_id),
                    "Absenci může omluvit třídní učitel žáka.",
                )
                require(
                    record.student_id == request.student_id
                    and record.status != "present",
                    "Absence nepatří žádosti.",
                )
                if decision == "approved":
                    conflict(
                        record.is_excused, "Absence už byla omluvena jiným rozhodnutím."
                    )
                pending.append((item, record))

            old_request = request.model_dump()
            for item, record in pending:
                old_item, old_record = item.model_dump(), record.model_dump()
                item.decision, item.decision_note = decision, note
                item.decided_by, item.decided_at = fresh.user.id, utcnow()
                if decision == "approved":
                    record.unexcused_by, record.unexcused_at = None, None
                    record.is_excused, record.excuse_reason = True, request.reason
                    record.excused_by, record.excused_at = fresh.user.id, utcnow()
                    record.updated_at = utcnow()
                for name, entity, before in (
                    ("absence_excuse_items", item, old_item),
                    ("attendance_records", record, old_record),
                ):
                    service = ClassbookDomainService(
                        self.repo.db, next(r for r in RESOURCES if r.name == name)
                    )
                    service.audit(fresh, entity, "updated", before)
            self.repo.flush()
            items = self.repo.rows("absence_excuse_items", request_id=request_id)
            if all(i["decision"] != "pending" for i in items) and (
                request.announced_to is None
                or instant(request.announced_to) <= utcnow()
            ):
                request.status, request.closed_at = "closed", utcnow()
                request.updated_at = utcnow()
            service = ClassbookDomainService(
                self.repo.db,
                next(r for r in RESOURCES if r.name == "absence_excuse_requests"),
            )
            service.audit(fresh, request, "updated", old_request)
            self.repo.flush()
            return [item for item, _ in pending]

        def action(fresh: AccessContext) -> Any:
            if command_id is None:
                return apply(fresh)
            from bod_core.operations.schemas import IdempotentCommand
            from bod_core.operations.service import execute

            from .repository import ClassbookRepository
            from .schemas import AbsenceExcuseItemsRead

            for record_id in record_ids:
                authorize(
                    ClassbookRepository(self.repo.db).can_decide(fresh, record_id),
                    "K rozhodnutí o absenci nemáš aktuální oprávnění.",
                )

            class DecisionCommand(IdempotentCommand):
                record_ids: list[UUID]
                decision: str
                note: str | None

            payload = DecisionCommand(
                command_id=command_id,
                record_ids=record_ids,
                decision=decision,
                note=note,
            )
            result = execute(
                self.repo,
                fresh,
                payload,
                "classbook.excuse_decide",
                request_id,
                lambda: {
                    "items": [
                        AbsenceExcuseItemsRead.model_validate(item).model_dump(
                            mode="json"
                        )
                        for item in apply(fresh)
                    ]
                },
            )
            return result["items"]

        return self.transaction(actor, "attendance.excuse", action)

    def resolve_attendance(
        self, actor: AccessContext, payload: AttendanceResolutionBatch
    ) -> list[dict[str, Any]]:
        from .repository import ClassbookRepository

        ids = [record.id for record in payload.records]
        require(len(ids) == len(set(ids)), "Vyberte unikátní hodiny.")
        require(bool(payload.reason.strip()), "Doplňte důvod rozhodnutí.")

        def resolve(fresh: AccessContext) -> list[dict[str, Any]]:
            records = [
                self.repo.one("attendance_records", id=record_id) for record_id in ids
            ]
            self.repo.lock_records(
                *("student:" + str(row["student_id"]) for row in records),
                *("entry:" + str(row["classbook_entry_id"]) for row in records),
            )
            repo = ClassbookRepository(self.repo.db)
            pending = []
            for selected in payload.records:
                authorize(
                    repo.can_decide(fresh, selected.id),
                    "Absenci může vyřídit pouze třídní učitel žáka.",
                )
                record = self.repo.entity(AttendanceRecords, {"id": selected.id})
                conflict(
                    instant(record.updated_at) != instant(selected.expected_updated_at),
                    "Docházka se mezitím změnila. Obnovte přehled.",
                )
                lesson = self.repo.one(
                    "classbook_entries", id=record.classbook_entry_id
                )
                require(
                    record.status != "present" and lesson["status"] == "signed",
                    "Vyřídit lze pouze absenci v podepsané hodině.",
                )
                conflict(
                    repo.has_pending_excuse(selected.id),
                    "Hodina patří do čekající omluvenky. Vyřiďte její žádost.",
                )
                pending.append(record)
            for record in pending:
                before = record.model_dump()
                record.is_excused = payload.resolution == "excused"
                record.excused_by = fresh.user.id if record.is_excused else None
                record.excused_at = utcnow() if record.is_excused else None
                record.unexcused_by = (
                    fresh.user.id if payload.resolution == "unexcused" else None
                )
                record.unexcused_at = (
                    utcnow() if payload.resolution == "unexcused" else None
                )
                record.excuse_reason = payload.reason.strip()
                record.updated_at = utcnow()
                self.audit(fresh, record, "updated", before)
            self.repo.flush()
            return [record.model_dump() for record in pending]

        def action(fresh: AccessContext) -> list[dict[str, Any]]:
            if payload.command_id is None:
                return resolve(fresh)
            from bod_core.operations.schemas import IdempotentCommand
            from bod_core.operations.service import execute

            from .schemas import AttendanceRecordsRead

            class ResolutionCommand(IdempotentCommand):
                batch: AttendanceResolutionBatch

            repo = ClassbookRepository(self.repo.db)
            for identity in ids:
                authorize(
                    repo.can_decide(fresh, identity),
                    "K rozhodnutí o absenci nemáš aktuální oprávnění.",
                )
            result = execute(
                self.repo,
                fresh,
                ResolutionCommand(command_id=payload.command_id, batch=payload),
                "classbook.attendance_resolution",
                None,
                lambda: {
                    "records": [
                        AttendanceRecordsRead.model_validate(
                            row | {"note": None}
                        ).model_dump(mode="json")
                        for row in resolve(fresh)
                    ]
                },
            )
            return list(result["records"])

        return self.transaction(actor, "attendance.excuse", action)

    def withdraw(self, actor: AccessContext, request_id: Any) -> Any:
        def action(fresh: AccessContext) -> Any:
            request_data = self.repo.one("absence_excuse_requests", id=request_id)
            self.repo.lock_records("student:" + str(request_data["student_id"]))
            entity = self.repo.entity(AbsenceExcuseRequests, {"id": request_id})
            require(
                entity.requested_by == fresh.user.id,
                "Žádost může stáhnout její žadatel.",
            )
            authorize(
                self.owns_request(fresh, request_data, "request_excuse"),
                "Pověření k žákovi již není platné.",
            )
            require(entity.status == "open", "Žádost už není otevřená.")
            old = entity.model_dump()
            entity.status, entity.closed_at, entity.updated_at = (
                "withdrawn",
                utcnow(),
                utcnow(),
            )
            self.repo.flush()
            self.audit(fresh, entity, "updated", old)
            return entity

        return self.transaction(actor, "attendance.request", action)
