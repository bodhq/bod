from datetime import date, timedelta
from typing import Any, cast

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import (
    DomainService,
    conflict,
    instant,
    overlaps,
    require,
)
from bod_core.modules import run_hooks
from bod_core.users.models import utcnow

from .checks import block_occurrence_issues, lesson_issues
from .cycles import cycle_type, mondays
from .models import TeachingPlanCalendarWeeks, TimetableVersions
from .repository import SCHOOL_ZONE, filtered_page, resolved_lessons
from .room_selection import room_type_matches


def validate_collisions(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    *,
    check_unavailability: bool = True,
    check_resources: bool = True,
) -> None:
    for issue in lesson_issues(
        repo,
        lessons,
        check_unavailability=check_unavailability,
        check_resources=check_resources,
    ):
        if issue.code.endswith(("_collision", "_unavailable")):
            conflict(True, issue.message)
        require(False, issue.message)


def validate_published(
    repo: DomainRepository,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    check_resources: bool = True,
) -> None:
    if date_from is None:
        date_from = utcnow().astimezone(SCHOOL_ZONE).date()
    versions = [v for v in repo.rows("timetable_versions") if v["status"] != "draft"]
    published_plans = {v["teaching_plan_id"] for v in versions}
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    for assignment in repo.rows("teaching_assignments"):
        if assignment["teaching_plan_id"] in published_plans:
            require(
                groups[assignment["group_id"]]["school_year_id"]
                == plans[assignment["teaching_plan_id"]]["school_year_id"],
                "Skupina publikovaného plánu má jiný školní rok.",
            )
    years = {y["id"]: y for y in repo.rows("school_years")}
    # presunuta vyuka take musi zustat uvnitr skolniho roku sveho planu
    versions = [
        version
        for version in versions
        if years[plans[version["teaching_plan_id"]]["school_year_id"]]["ends_on"]
        > date_from
        and (
            date_to is None
            or years[plans[version["teaching_plan_id"]]["school_year_id"]]["starts_on"]
            < date_to
        )
    ]
    if not versions:
        return
    validate_collisions(
        repo,
        resolved_lessons(repo, versions, date_from=date_from, date_to=date_to),
        check_unavailability=False,
        check_resources=check_resources,
    )
    from bod_core.operations.configuration import school_zone

    from .extra_lessons import extra_findings

    for extra in repo.rows("timetable_extra_lessons", status="published"):
        day = instant(extra["starts_at"]).astimezone(school_zone(repo)).date()
        if day < date_from or (date_to is not None and day >= date_to):
            continue
        for issue in extra_findings(repo, extra):
            if issue.code in {"teacher_unavailable", "room_unavailable"}:
                continue
            if not check_resources and issue.code in {
                "room_missing",
                "room_inactive",
                "room_capacity",
                "room_type",
                "reservation_collision",
            }:
                continue
            conflict(True, issue.message)


class TimetableService(DomainService):
    def list_filtered(
        self, actor: AccessContext, offset: int, limit: int, **filters: Any
    ) -> list[Any]:
        self.access.require(actor, self.resource.permission)
        return filtered_page(self.repo, self.resource.model, offset, limit, **filters)

    def user_role(self, user_id: Any, role: str) -> None:
        from .repository import PlanningSnapshot

        if isinstance(self.repo, PlanningSnapshot):
            user = self.repo.one("users", id=user_id)
            scopes = {
                r["role_code"]: r["school_role_code"]
                for r in self.repo.rows("role_school_scopes")
            }
            scopes.update({code: code for code in ("student", "parent", "teacher")})
            require(user["is_active"], "Účet musí být aktivní.")
            require(
                any(
                    scopes.get(r["role_code"]) == role
                    for r in self.repo.rows("user_roles", user_id=user_id)
                ),
                f"Účet musí mít roli {role}.",
            )
            return
        super().user_role(user_id, role)

    def plan_for(self, name: str, data: dict[str, Any]) -> dict[str, Any] | None:
        if name == "teaching_plans":
            return data
        if "teaching_plan_id" in data:
            return self.repo.one("teaching_plans", id=data["teaching_plan_id"])
        if name == "teaching_assignment_weeks":
            assignment = self.repo.one(
                "teaching_assignments", id=data["teaching_assignment_id"]
            )
            return self.repo.one("teaching_plans", id=assignment["teaching_plan_id"])
        if name in {"teaching_blocks", "teaching_block_members"}:
            week = self.repo.one("teaching_cycle_weeks", id=data["cycle_week_id"])
            return self.repo.one("teaching_plans", id=week["teaching_plan_id"])
        return None

    def frozen(self, data: dict[str, Any]) -> None:
        name = self.resource.name
        plan = self.plan_for(name, data)
        # An unfrozen draft version can be created against an already frozen plan.
        if plan and name != "timetable_versions":
            conflict(plan.get("frozen_at") is not None, "Plán výuky je zmrazený.")
        if name == "timetable_versions":
            conflict(
                data.get("status", "draft") != "draft", "Publikovaná verze je neměnná."
            )
        if name in {"timetable_entries", "timetable_preferences"}:
            version = self.repo.one(
                "timetable_versions", id=data["timetable_version_id"]
            )
            conflict(version["status"] != "draft", "Publikovaná verze je neměnná.")
        if name == "time_grids":
            conflict(data.get("frozen_at") is not None, "Zvonění je zmrazené.")
        if name == "time_slots":
            grid = self.repo.one("time_grids", id=data["time_grid_id"])
            conflict(grid["frozen_at"] is not None, "Zvonění je zmrazené.")

    def validate(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        super().validate(data, old, actor)
        name = self.resource.name
        if name == "teaching_plans" and old is None:
            from bod_core.operations.configuration import configuration

            data["timezone"] = configuration(self.repo)["timezone"]
        self.frozen(data)
        if old:
            self.frozen(old)
            if (
                name == "teaching_plans"
                and data["school_year_id"] != old["school_year_id"]
            ):
                conflict(
                    any(
                        self.repo.rows(table, teaching_plan_id=old["id"])
                        for table in (
                            "teaching_assignments",
                            "timetable_versions",
                            "teaching_plan_calendar_days",
                        )
                    )
                    or bool(
                        self.repo.rows(
                            "teaching_plan_calendar_weeks",
                            teaching_plan_id=old["id"],
                            is_override=True,
                        )
                    ),
                    "Plánu se zadáním, variantami nebo kalendářními výjimkami "
                    "nelze změnit školní rok.",
                )
            if name == "teaching_assignments" and (
                data["teaching_plan_id"] != old["teaching_plan_id"]
            ):
                conflict(
                    bool(
                        self.repo.rows(
                            "teaching_assignment_weeks",
                            teaching_assignment_id=old["id"],
                        )
                    ),
                    "Zadání s úvazky nelze přesunout do jiného plánu.",
                )
            if name == "time_slots" and data["time_grid_id"] != old["time_grid_id"]:
                conflict(
                    bool(self.repo.rows("timetable_entries", time_slot_id=old["id"])),
                    "Používaný slot nelze přesunout do jiného zvonění.",
                )
            if name == "timetable_versions" and any(
                data[key] != old[key] for key in ("teaching_plan_id", "time_grid_id")
            ):
                conflict(
                    bool(
                        self.repo.rows(
                            "timetable_entries", timetable_version_id=old["id"]
                        )
                    ),
                    "Verzi s položkami nelze změnit plán ani zvonění. "
                    "Nejdřív vypořádej její položky nebo založ novou variantu.",
                )
        if name == "teaching_plans":
            self.repo.one("school_years", id=data["school_year_id"])
        if name in {"teaching_cycle_steps", "teaching_plan_calendar_weeks"}:
            week = self.repo.one("teaching_cycle_weeks", id=data["cycle_week_id"])
            require(
                week["teaching_plan_id"] == data["teaching_plan_id"],
                "Typ týdne patří do jiného plánu.",
            )
        if name in {"teaching_plan_calendar_weeks", "teaching_plan_calendar_days"}:
            plan = self.repo.one("teaching_plans", id=data["teaching_plan_id"])
            year = self.repo.one("school_years", id=plan["school_year_id"])
            if name.endswith("weeks"):
                require(
                    data["week_starts_on"]
                    in mondays(year["starts_on"], year["ends_on"]),
                    "Týden nezasahuje do školního roku.",
                )
                if not data.get("is_override"):
                    expected = cycle_type(
                        plan["cycle_anchor_monday"],
                        data["week_starts_on"],
                        self.repo.rows(
                            "teaching_cycle_steps", teaching_plan_id=plan["id"]
                        ),
                    )
                    require(
                        data["cycle_week_id"] == expected,
                        "Automatický týden neodpovídá cyklu.",
                    )
            else:
                require(
                    year["starts_on"] <= data["calendar_date"] < year["ends_on"],
                    "Datum je mimo školní rok.",
                )
        if name == "teaching_assignments":
            plan = self.repo.one("teaching_plans", id=data["teaching_plan_id"])
            group = self.repo.one("teaching_groups", id=data["group_id"])
            require(
                group["school_year_id"] == plan["school_year_id"],
                "Skupina má jiný školní rok.",
            )
        if name == "teaching_assignment_weeks":
            require(data["periods"] >= 0, "Dotace musí být nezáporná.")
            if data["periods"] == 0:
                conflict(
                    bool(
                        self.repo.rows(
                            "timetable_entries",
                            teaching_assignment_id=data["teaching_assignment_id"],
                            cycle_week_id=data["cycle_week_id"],
                        )
                    ),
                    "Týden s nulovou dotací nesmí obsahovat výuku.",
                )
            assignment = self.repo.one(
                "teaching_assignments", id=data["teaching_assignment_id"]
            )
            week = self.repo.one("teaching_cycle_weeks", id=data["cycle_week_id"])
            require(
                assignment["teaching_plan_id"] == week["teaching_plan_id"],
                "Zadání a týden mají jiný plán.",
            )
        if name == "teaching_block_members":
            block = self.repo.one("teaching_blocks", id=data["block_id"])
            require(
                block["cycle_week_id"] == data["cycle_week_id"],
                "Blok má jiný typ týdne.",
            )
            assignment = self.repo.one(
                "teaching_assignments", id=data["teaching_assignment_id"]
            )
            week = self.repo.one("teaching_cycle_weeks", id=data["cycle_week_id"])
            require(
                assignment["teaching_plan_id"] == week["teaching_plan_id"],
                "Blok a zadání mají jiný plán.",
            )
        if name == "time_slots":
            for slot in self.repo.rows("time_slots", time_grid_id=data["time_grid_id"]):
                if old and slot["id"] == old["id"]:
                    continue
                conflict(
                    overlaps(
                        data["start_time"],
                        data["end_time"],
                        slot["start_time"],
                        slot["end_time"],
                    ),
                    "Sloty zvonění se překrývají.",
                )
        if name == "timetable_versions":
            require(
                data.get("valid_from") is not None or data.get("valid_to") is None,
                "Konec platnosti vyžaduje také začátek platnosti.",
            )
            if data.get("valid_to") is None and data.get("valid_from") is not None:
                plan = self.repo.one("teaching_plans", id=data["teaching_plan_id"])
                year = self.repo.one("school_years", id=plan["school_year_id"])
                data["valid_to"] = year["ends_on"]
            require(data.get("status", "draft") == "draft", "Použij akci publikování.")
            require(
                data.get("based_on_version_id") != data.get("id")
                or data.get("id") is None,
                "Verze nemůže vycházet ze sebe.",
            )
            if data.get("based_on_version_id"):
                base = self.repo.one(
                    "timetable_versions", id=data["based_on_version_id"]
                )
                base_plan = self.repo.one("teaching_plans", id=base["teaching_plan_id"])
                plan = self.repo.one("teaching_plans", id=data["teaching_plan_id"])
                require(
                    base_plan["school_year_id"] == plan["school_year_id"],
                    "Původní verze má jiný školní rok.",
                )
        if name == "timetable_entries":
            if old:
                require(
                    data.get("expected_state") is not None,
                    "Pošli expected_state z načtené položky rozvrhu.",
                )
                if data["expected_state"] != old:
                    from .schemas import TimetableEntriesRead, TimetableEntryState

                    error = AccessError(
                        "conflict",
                        "Položku mezitím změnil jiný uživatel. Načti aktuální verzi.",
                    )
                    error.reason = "stale_entry"
                    error.context = {
                        "current": TimetableEntriesRead.model_validate(old).model_dump(
                            mode="json"
                        ),
                        "expected": TimetableEntryState.model_validate(
                            data["expected_state"]
                        ).model_dump(mode="json"),
                    }
                    raise error
            self.validate_entry(data)
        if name == "timetable_preferences":
            from .preferences import validate_preference

            validate_preference(self, data)
            require(
                data["weight"] is not None and data["weight"] >= 0,
                "Váha musí být nezáporná.",
            )
        if "teacher_id" in data and (
            old is None or old.get("teacher_id") != data["teacher_id"]
        ):
            self.user_role(data["teacher_id"], "teacher")
        if name == "lesson_occurrences":
            require(old is None, "Identita konkrétní hodiny je neměnná.")
            entry = self.repo.one("timetable_entries", id=data["timetable_entry_id"])
            version = self.repo.one(
                "timetable_versions", id=entry["timetable_version_id"]
            )
            require(
                version["status"] in {"published", "archived"},
                "Hodina vyžaduje publikovanou verzi.",
            )
            lessons = resolved_lessons(self.repo, [version])
            require(
                any(
                    r["timetable_entry_id"] == entry["id"]
                    and r["scheduled_date"] == data["scheduled_date"]
                    for r in lessons
                ),
                "Datum neodpovídá výukovému dni, cyklu nebo platnosti rozvrhu.",
            )
        if name == "lesson_changes":
            self.access.require(actor, "timetable.substitute")
            self.validate_change(data, old)

    def validate_entry(
        self,
        data: dict[str, Any],
        *,
        check_room_active: bool = True,
        check_room_type: bool = True,
    ) -> None:
        version = self.repo.one("timetable_versions", id=data["timetable_version_id"])
        assignment = self.repo.one(
            "teaching_assignments", id=data["teaching_assignment_id"]
        )
        week = self.repo.one("teaching_cycle_weeks", id=data["cycle_week_id"])
        slot = self.repo.one("time_slots", id=data["time_slot_id"])
        require(
            version["teaching_plan_id"]
            == assignment["teaching_plan_id"]
            == week["teaching_plan_id"],
            "Verze, zadání a typ týdne musí mít stejný plán.",
        )
        require(
            slot["time_grid_id"] == version["time_grid_id"],
            "Slot patří do jiného zvonění.",
        )
        workload = self.repo.one(
            "teaching_assignment_weeks",
            teaching_assignment_id=assignment["id"],
            cycle_week_id=week["id"],
        )
        require(workload["periods"] > 0, "V týdnu s nulovou dotací se neučí.")
        if data["room_id"] is not None:
            room = self.repo.one("rooms", id=data["room_id"])
            if check_room_active:
                require(room["is_active"], "Místnost není aktivní.")
            if check_room_type:
                require(room_type_matches(assignment, room), "Nesprávný typ místnosti.")

    def validate_change(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        *,
        check_dependencies: bool = True,
    ) -> None:
        occurrence = self.repo.one(
            "lesson_occurrences", id=data["lesson_occurrence_id"]
        )
        if self.repo.rows(
            "timetable_occurrence_retirements", lesson_occurrence_id=occurrence["id"]
        ):
            from .planning import fail

            fail("occurrence_retired", "Nahrazenou hodinu nelze měnit suplováním.")
        if old:
            require(
                old["lesson_occurrence_id"] == occurrence["id"],
                "Nelze změnit identitu hodiny.",
            )
        from .repository import effective_occurrence_entry

        entry = effective_occurrence_entry(self.repo, occurrence)
        version = self.repo.one("timetable_versions", id=entry["timetable_version_id"])
        if check_dependencies:
            run_hooks("timetable.before_change", self.repo, occurrence["id"])
        if data.get("replacement_teacher_id"):
            self.user_role(data["replacement_teacher_id"], "teacher")
        if data.get("replacement_time_slot_id"):
            slot = self.repo.one("time_slots", id=data["replacement_time_slot_id"])
            if slot["time_grid_id"] != version["time_grid_id"]:
                equivalent = [
                    candidate
                    for candidate in self.repo.rows(
                        "time_slots", time_grid_id=version["time_grid_id"]
                    )
                    if candidate["start_time"] == slot["start_time"]
                    and candidate["end_time"] == slot["end_time"]
                ]
                require(len(equivalent) == 1, "Náhradní slot má jiné zvonění.")
                data["replacement_time_slot_id"] = equivalent[0]["id"]
        if data.get("replacement_date"):
            plan = self.repo.one("teaching_plans", id=version["teaching_plan_id"])
            year = self.repo.one("school_years", id=plan["school_year_id"])
            require(
                year["starts_on"] <= data["replacement_date"] < year["ends_on"],
                "Přesun je mimo školní rok.",
            )
        if data.get("replacement_room_id"):
            room = self.repo.one("rooms", id=data["replacement_room_id"])
            require(room["is_active"], "Náhradní místnost není aktivní.")
        if data["change_type"] == "cancelled":
            require(
                not any(
                    data.get(k)
                    for k in (
                        "replacement_teacher_id",
                        "room_changed",
                        "replacement_room_id",
                        "replacement_date",
                        "replacement_time_slot_id",
                    )
                ),
                "Zrušená hodina nesmí mít náhrady.",
            )
        else:
            require(
                any(
                    data.get(k)
                    for k in (
                        "replacement_teacher_id",
                        "room_changed",
                        "replacement_date",
                        "replacement_time_slot_id",
                    )
                ),
                "Změna je prázdná.",
            )
        require(
            data.get("room_changed") or data.get("replacement_room_id") is None,
            "Náhradní místnost vyžaduje room_changed.",
        )

    def validate_delete(self, old: dict[str, Any], actor: AccessContext) -> None:
        self.frozen(old)
        if self.resource.name == "timetable_versions":
            self.repo.remove_rows(
                "timetable_preferences", timetable_version_id=old["id"]
            )
        if self.resource.name == "lesson_changes":
            self.access.require(actor, "timetable.substitute")
            self.validate_change(old, old)
        if self.resource.name == "lesson_occurrences":
            conflict(True, "Konkrétní hodiny tvoří historii a nemažou se.")

    def after_write(
        self,
        data: dict[str, Any] | None,
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        name = self.resource.name
        if name == "timetable_versions" and data and old is None:
            from .preference_defaults import install_defaults

            install_defaults(self, actor, data["id"])
        if name in {"teaching_cycle_steps", "teaching_plans"}:
            rows = [row for row in (data, old) if row]
            plan_ids = {
                row["id"] if name == "teaching_plans" else row["teaching_plan_id"]
                for row in rows
            }
            for plan_id in plan_ids:
                if self.repo.rows("teaching_plans", id=plan_id):
                    self.regenerate_calendar(plan_id, allow_incomplete=True)
        if name == "lesson_changes":
            # Absence is a fact that may have unresolved substitutions. Keep
            # timetable collisions strict without rejecting unrelated absences.
            change = data or old
            assert change is not None
            occurrence = self.repo.one(
                "lesson_occurrences", id=change["lesson_occurrence_id"]
            )
            from .repository import effective_occurrence

            entry, scheduled_date = effective_occurrence(self.repo, occurrence)
            version = self.repo.one(
                "timetable_versions", id=entry["timetable_version_id"]
            )
            all_lessons = resolved_lessons(self.repo, [version], include_cancelled=True)
            for issue in block_occurrence_issues(
                self.repo,
                all_lessons,
            ):
                conflict(
                    entry["id"] in issue.entry_ids
                    and issue.first_date == scheduled_date,
                    issue.message + " Přesuň nebo zruš všechny členy dávkovou změnou.",
                )
            from .preferences import consecutive_occurrence_issues

            for issue in consecutive_occurrence_issues(
                self.repo, [r for r in all_lessons if r["change_type"] != "cancelled"]
            ):
                conflict(
                    entry["teaching_assignment_id"] in issue.teaching_assignment_ids,
                    issue.message,
                )
            dates = {scheduled_date}
            dates.update(
                row["replacement_date"]
                for row in (data, old)
                if row and row.get("replacement_date") is not None
            )
            lessons = resolved_lessons(
                self.repo, date_from=min(dates), date_to=max(dates) + timedelta(days=1)
            )
            validate_collisions(
                self.repo, lessons, check_unavailability=False, check_resources=False
            )
            affected = [
                row
                for row in lessons
                if row["lesson_occurrence_id"] == occurrence["id"]
            ]
            validate_collisions(self.repo, affected)
            if data is not None:
                run_hooks("communication.lesson_changed", self.repo, actor, data)

    def regenerate_calendar(
        self, plan_id: Any, *, allow_incomplete: bool = False
    ) -> None:
        plan = self.repo.one("teaching_plans", id=plan_id)
        conflict(plan["frozen_at"] is not None, "Plán výuky je zmrazený.")
        steps = self.repo.rows("teaching_cycle_steps", teaching_plan_id=plan_id)
        self.repo.remove_rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan_id, is_override=False
        )
        positions = sorted(s["position"] for s in steps)
        complete = positions == list(range(1, len(steps) + 1)) and bool(steps)
        if allow_incomplete and not complete:
            return
        require(complete, "Cyklus musí mít kroky souvisle očíslované od 1.")
        year = self.repo.one("school_years", id=plan["school_year_id"])
        overrides = {
            r["week_starts_on"]
            for r in self.repo.rows(
                "teaching_plan_calendar_weeks", teaching_plan_id=plan_id
            )
        }
        for monday in mondays(year["starts_on"], year["ends_on"]):
            if monday not in overrides:
                self.repo.add(
                    TeachingPlanCalendarWeeks(
                        teaching_plan_id=plan_id,
                        week_starts_on=monday,
                        cycle_week_id=cycle_type(
                            plan["cycle_anchor_monday"], monday, steps
                        ),
                    )
                )
        self.repo.flush()

    def validate_publication(self, version: dict[str, Any]) -> None:
        from .publication import publication_findings, reject_publication

        reject_publication(publication_findings(self, version))

    def publish(
        self,
        actor: AccessContext,
        key: dict[str, Any],
        *,
        _actor: AccessContext | None = None,
    ) -> Any:
        def action(fresh: AccessContext) -> Any:
            entity = self.repo.entity(self.resource.model, key)
            old = entity.model_dump()
            self.validate_publication(old)
            if old["valid_to"] is None:
                plan = self.repo.one("teaching_plans", id=old["teaching_plan_id"])
                year = self.repo.one("school_years", id=plan["school_year_id"])
                cast(TimetableVersions, entity).valid_to = year["ends_on"]
            entity.status = "published"
            entity.published_at = utcnow()
            for table, identity in (
                ("teaching_plans", old["teaching_plan_id"]),
                ("time_grids", old["time_grid_id"]),
                ("room_distance_models", old["distance_model_id"]),
            ):
                if identity is not None:
                    self.freeze_parent(table, identity)
            self.repo.flush()
            self.audit(fresh, entity, "updated", old)
            return entity

        if _actor is not None:
            return action(_actor)
        return self.transaction(actor, "timetable.publish", action)

    def freeze_parent(self, name: str, identity: Any) -> None:
        # Keep writes in the repository while resolving model classes lazily.
        from bod_rooms.resources import RESOURCES as rooms

        from .resources import RESOURCES

        resource = next(r for r in [*RESOURCES, *rooms] if r.name == name)
        parent = self.repo.entity(resource.model, {"id": identity})
        if parent.model_dump()["frozen_at"] is None:
            parent.frozen_at = utcnow()

    def close(self, actor: AccessContext, key: dict[str, Any], valid_to: Any) -> Any:
        def action(fresh: AccessContext) -> Any:
            entity = self.repo.entity(self.resource.model, key)
            old = entity.model_dump()
            require(old["status"] == "published", "Ukončit lze publikovanou verzi.")
            plan = self.repo.one("teaching_plans", id=old["teaching_plan_id"])
            year = self.repo.one("school_years", id=plan["school_year_id"])
            require(
                old["valid_from"] < valid_to
                and valid_to <= year["ends_on"]
                and (old["valid_to"] is None or valid_to <= old["valid_to"]),
                "Platnost lze pouze zkrátit.",
            )
            entry_ids = {
                r["id"]
                for r in self.repo.rows(
                    "timetable_entries", timetable_version_id=old["id"]
                )
            }
            conflict(
                any(
                    o["timetable_entry_id"] in entry_ids
                    and o["scheduled_date"] >= valid_to
                    for o in self.repo.rows("lesson_occurrences")
                ),
                "Ukončení by odřízlo existující konkrétní hodiny.",
            )
            entity.valid_to = valid_to
            entity.status = "archived"
            self.repo.flush()
            self.audit(fresh, entity, "updated", old)
            return entity

        return self.transaction(actor, "timetable.publish", action)
