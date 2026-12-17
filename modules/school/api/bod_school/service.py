from collections import defaultdict
from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import DomainService, conflict, overlaps, require
from bod_core.modules import run_hooks
from sqlalchemy import select

from .models import TeachingGroupMemberships, TeachingGroups
from .repository import group_candidates
from .resources import RESOURCES
from .schemas import CreateGroupFromFilter, PopulateGroupFromFilter


class SchoolDomainService(DomainService):
    def create_from_filter(
        self, actor: AccessContext, payload: CreateGroupFromFilter
    ) -> dict[str, Any]:
        def action(fresh: AccessContext) -> dict[str, Any]:
            resource = next(r for r in RESOURCES if r.name == "teaching_groups")
            groups = SchoolDomainService(self.repo.db, resource)
            data = payload.group.model_dump()
            groups.validate(data, None, fresh)
            group = TeachingGroups.model_validate(data)
            self.repo.add(group)
            self.repo.flush()
            groups.after_write(group.model_dump(), None, fresh)
            groups.audit(fresh, group, "created", None)
            result = self._populate_filtered_group(group.model_dump(), payload, fresh)
            require(bool(result["memberships"]), "Filtru neodpovídají žádní žáci.")
            return result

        return self.transaction(actor, "school.manage", action)

    def populate_from_filter(
        self,
        actor: AccessContext,
        group_id: UUID,
        payload: PopulateGroupFromFilter,
    ) -> dict[str, Any]:
        def action(fresh: AccessContext) -> dict[str, Any]:
            group = self.repo.one("teaching_groups", id=group_id)
            return self._populate_filtered_group(group, payload, fresh)

        return self.transaction(actor, "school.manage", action)

    def _populate_filtered_group(
        self,
        group: dict[str, Any],
        payload: PopulateGroupFromFilter,
        actor: AccessContext,
    ) -> dict[str, Any]:
        require(
            group["membership_mode"] == "explicit",
            "Celá třída odvozuje členství z evidence tříd.",
        )
        selected = group_candidates(self.repo, group, payload.filters)
        year = self.repo.one("school_years", id=group["school_year_id"])
        self.within_year(payload.filters.on_date, payload.valid_to, year)
        created = []
        skipped = []
        for candidate in selected:
            if candidate["is_member"]:
                skipped.append(candidate["student_id"])
                continue
            end = payload.valid_to or year["ends_on"]
            if group["division_id"] and payload.valid_to is None:
                end = min(end, candidate["valid_to"] or year["ends_on"])
            data = dict(
                group_id=group["id"],
                student_id=candidate["student_id"],
                valid_from=payload.filters.on_date,
                valid_to=end,
                origin="manual",
                created_by=actor.user.id,
            )
            self.validate(data, None, actor)
            entity = TeachingGroupMemberships.model_validate(data)
            self.repo.add(entity)
            self.repo.flush()
            self.audit(actor, entity, "created", None)
            created.append(entity)
        self.validate_school()
        if created:
            self.validate_roster_changes([entity.model_dump() for entity in created])
        return dict(group=group, memberships=created, skipped_student_ids=skipped)

    def validate(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        super().validate(data, old, actor)
        table = self.resource.name
        if table == "class_enrollments":
            for key, catalog in (
                ("study_field_id", "study_fields"),
                ("specialization_id", "specializations"),
            ):
                if data.get(key) and (old is None or old.get(key) != data[key]):
                    require(
                        self.repo.one(catalog, id=data[key])["is_active"],
                        "Nové přiřazení vyžaduje aktivní obor nebo zaměření.",
                    )
        if table in {"class_enrollments", "teaching_group_memberships"}:
            entries = self.repo.rows("registry_students", person_id=data["student_id"])
            if entries:
                require(
                    data.get("registry_student_id") in {None, entries[0]["id"]},
                    "Zařazení patří jiné matriční osobě.",
                    reason="school_membership_identity_conflict",
                )
                data["registry_student_id"] = entries[0]["id"]
            if (
                old
                and old.get("registry_student_id")
                and data.get("student_id") != old["student_id"]
            ):
                registry = self.repo.table("registry_students")
                proposed_identity = self.repo.db.execute(
                    select(registry.c.id).where(
                        registry.c.person_id == data.get("student_id")
                    )
                ).scalar_one_or_none()
                require(
                    proposed_identity == old["registry_student_id"],
                    "Zařazení patří jiné matriční osobě; "
                    "změna účtu vyžaduje samostatný převod.",
                    reason="school_membership_identity_conflict",
                )
            parent_table = (
                "classes" if table == "class_enrollments" else "teaching_groups"
            )
            parent_key = "class_id" if table == "class_enrollments" else "group_id"
            parent = self.repo.one(parent_table, id=data[parent_key])
            year = self.repo.one("school_years", id=parent["school_year_id"])
            if data.get("valid_to") is None:
                data["valid_to"] = year["ends_on"]
        run_hooks("school.before_write", self.repo, table, data, old)
        roles = {
            "class_teacher_id": "teacher",
            "student_id": "student",
            "parent_id": "parent",
        }
        for field, role in roles.items():
            if data.get(field) and (old is None or old.get(field) != data[field]):
                self.user_role(data[field], role)
        if table == "parent_students":
            require(
                data["parent_id"] != data["student_id"], "Rodič a žák se musí lišit."
            )
        if table == "teaching_group_memberships" and (
            old is None or data.get("origin") != old["origin"]
        ):
            require(
                data.get("origin", "manual") == "manual",
                "Generovaný původ nastavuje pouze dělení skupin.",
            )

    def after_write(
        self,
        data: dict[str, Any] | None,
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        if self.resource.name == "parent_students":
            from bod_core.domain.workflows import audit
            from bod_core.users.models import utcnow

            from .models import ParentAccessGrants

            link = data or old
            if link:
                rows = self.repo.rows(
                    "parent_access_grants",
                    parent_id=link["parent_id"],
                    student_id=link["student_id"],
                )
                if data is not None and not rows:
                    grant = ParentAccessGrants(
                        parent_id=data["parent_id"],
                        student_id=data["student_id"],
                        relationship="unspecified",
                        access_from=date.min,
                        can_read=True,
                        can_request_excuse=False,
                        source="legacy_parent_students",
                        legacy=True,
                        created_by=actor.user.id,
                    )
                    self.repo.add(grant)
                    self.repo.flush()
                    audit(self, actor, "school.parent_access_granted", grant)
                elif data is None:
                    for row in rows:
                        if row["revoked_at"] is None:
                            grant = self.repo.entity(
                                ParentAccessGrants, {"id": row["id"]}
                            )
                            grant.revoked_at, grant.revoked_by = utcnow(), actor.user.id
                            grant.revocation_reason = "parent_link_removed"
                            self.repo.add(grant)
                            audit(
                                self, actor, "school.parent_access_revoked", grant, row
                            )
                    self.repo.flush()
        if self.resource.name not in {"subjects", "parent_students", "study_fields"}:
            self.validate_school()
        if self.resource.name in {
            "class_enrollments",
            "teaching_group_memberships",
        }:
            self.validate_roster_changes([row for row in (data, old) if row])

    def validate_roster_changes(self, rows: list[dict[str, Any]]) -> None:
        run_hooks("school.roster_changed", self.repo, rows)

    def validate_school(self) -> None:
        years = self.repo.rows("school_years")
        years_by_id = {year["id"]: year for year in years}
        for i, year in enumerate(years):
            for other in years[i + 1 :]:
                conflict(
                    overlaps(
                        year["starts_on"],
                        year["ends_on"],
                        other["starts_on"],
                        other["ends_on"],
                    ),
                    "Školní roky se nesmějí překrývat.",
                )
        classes = {r["id"]: r for r in self.repo.rows("classes")}
        divisions = {r["id"]: r for r in self.repo.rows("group_divisions")}
        groups = {r["id"]: r for r in self.repo.rows("teaching_groups")}
        enrollments = self.repo.rows("class_enrollments")
        specializations = {r["id"]: r for r in self.repo.rows("specializations")}
        for enrollment in enrollments:
            if enrollment["specialization_id"] is not None:
                specialization = specializations[enrollment["specialization_id"]]
                require(
                    specialization["study_field_id"] is None
                    or specialization["study_field_id"] == enrollment["study_field_id"],
                    "Zaměření žáka musí patřit ke zvolenému oboru.",
                )
        enrollments_by_student: dict[Any, list[dict[str, Any]]] = defaultdict(list)
        for enrollment in enrollments:
            enrollments_by_student[enrollment["student_id"]].append(enrollment)
        for row in enrollments:
            year = years_by_id[classes[row["class_id"]]["school_year_id"]]
            self.within_year(row["valid_from"], row["valid_to"], year)
            for other in enrollments_by_student[row["student_id"]]:
                if row["id"] == other["id"] or row["student_id"] != other["student_id"]:
                    continue
                conflict(
                    overlaps(
                        row["valid_from"],
                        row["valid_to"],
                        other["valid_from"],
                        other["valid_to"],
                    ),
                    "Žák už má v tomto období evidenční třídu.",
                )
        for division in divisions.values():
            year_id = classes[division["class_id"]]["school_year_id"]
            year = years_by_id[year_id]
            require(
                year["starts_on"] <= division["effective_from"] < year["ends_on"],
                "Dělení musí začít uvnitř školního roku.",
            )
        for group in groups.values():
            derived = group["membership_mode"] == "class_enrollment"
            require(
                (
                    derived
                    and group["source_class_id"] is not None
                    and group["division_id"] is None
                )
                or (not derived and group["source_class_id"] is None),
                "Neplatný zdroj členství skupiny.",
            )
            require(
                (group["division_id"] is None and group["position"] is None)
                or (
                    group["division_id"] is not None
                    and group["position"] is not None
                    and group["position"] > 0
                ),
                "Neplatná pozice skupiny v dělení.",
            )
            if derived:
                require(
                    classes[group["source_class_id"]]["school_year_id"]
                    == group["school_year_id"],
                    "Skupina a třída mají jiný školní rok.",
                )
            if group["division_id"]:
                division = divisions[group["division_id"]]
                require(
                    classes[division["class_id"]]["school_year_id"]
                    == group["school_year_id"],
                    "Dělení a skupina mají jiný školní rok.",
                )
        memberships = self.repo.rows("teaching_group_memberships")
        memberships_by_student: dict[Any, list[dict[str, Any]]] = defaultdict(list)
        for membership in memberships:
            memberships_by_student[membership["student_id"]].append(membership)
        for row in memberships:
            group = groups[row["group_id"]]
            require(
                group["membership_mode"] == "explicit",
                "Celá třída odvozuje členství z evidence tříd.",
            )
            year = years_by_id[group["school_year_id"]]
            self.within_year(row["valid_from"], row["valid_to"], year)
            if group["division_id"]:
                division = divisions[group["division_id"]]
                require(
                    row["valid_from"] >= division["effective_from"],
                    "Členství předchází dělení.",
                )
                require(
                    any(
                        e["student_id"] == row["student_id"]
                        and e["class_id"] == division["class_id"]
                        and e["valid_from"] <= row["valid_from"]
                        and (
                            e["valid_to"] is None
                            or (row["valid_to"] or year["ends_on"]) <= e["valid_to"]
                        )
                        for e in enrollments_by_student[row["student_id"]]
                    ),
                    "Členství v dělení musí pokrývat zařazení do zdrojové třídy.",
                )
            for other in memberships_by_student[row["student_id"]]:
                if row["id"] == other["id"] or row["student_id"] != other["student_id"]:
                    continue
                other_group = groups[other["group_id"]]
                same_division = group["division_id"] is not None and (
                    group["division_id"] == other_group["division_id"]
                )
                if row["group_id"] == other["group_id"] or same_division:
                    conflict(
                        overlaps(
                            row["valid_from"],
                            row["valid_to"],
                            other["valid_from"],
                            other["valid_to"],
                        ),
                        "Členství žáka ve skupině nebo dělení se překrývá.",
                    )
        for table, method, field in (
            ("group_specialization_rules", "specialization", "specialization_id"),
            ("group_study_field_rules", "study_field", "study_field_id"),
        ):
            seen: set[tuple[Any, Any]] = set()
            for rule in self.repo.rows(table):
                group = groups[rule["group_id"]]
                require(
                    group["division_id"] is not None
                    and divisions[group["division_id"]]["method"] == method,
                    "Pravidlo musí odpovídat metodě dělení skupin.",
                )
                key = (group["division_id"], rule[field])
                conflict(key in seen, "Obor nebo zaměření už směruje do jiné skupiny.")
                seen.add(key)

    @staticmethod
    def within_year(start: date, end: date | None, year: dict[str, Any]) -> None:
        require(
            year["starts_on"] <= start < year["ends_on"],
            "Začátek intervalu je mimo školní rok.",
        )
        require(
            end is None or start < end <= year["ends_on"],
            "Konec intervalu je mimo školní rok.",
        )
