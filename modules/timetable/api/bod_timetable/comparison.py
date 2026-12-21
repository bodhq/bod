import json
from datetime import date, datetime, time
from typing import Any, Literal, cast
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from fastapi.encoders import jsonable_encoder
from sqlalchemy import Date, DateTime, Time, Uuid
from sqlalchemy.types import TypeDecorator, TypeEngine

from .analysis.service import analyze
from .models import TimetableSnapshots
from .planning import command
from .planning_schemas import PlanningCommand
from .repository import PlanningSnapshot, content_hash, resolved_lessons
from .service import TimetableService


def frozen_snapshot(source: DomainRepository, data: dict[str, Any]) -> PlanningSnapshot:
    snapshot = object.__new__(PlanningSnapshot)
    DomainRepository.__init__(snapshot, source.db, source.lock_namespace)
    snapshot.data = {}
    snapshot.frozen = True
    for name, rows in data.items():
        from bod_core.modules import table_available

        from .planning import fail

        if not table_available(name):
            fail(
                "snapshot_modules_unavailable",
                "Snímek vyžaduje modul, který nyní není nainstalovaný.",
                table=name,
            )
        table = source.table(name)
        converted = []
        for row in rows:
            record = dict(row)
            for key, value in record.items():
                if value is None or key not in table.c:
                    continue
                column_type = table.c[key].type
                while isinstance(column_type, TypeDecorator):
                    column_type = cast(TypeEngine[Any], column_type.impl)
                # JSON a ostatni hodnoty zustavaji beze zmeny; python_type neni povinne
                if isinstance(value, str):
                    if isinstance(column_type, Uuid):
                        record[key] = UUID(value)
                    elif isinstance(column_type, DateTime):
                        record[key] = datetime.fromisoformat(value)
                    elif isinstance(column_type, Date):
                        record[key] = date.fromisoformat(value)
                    elif isinstance(column_type, Time):
                        record[key] = time.fromisoformat(value)
            converted.append(record)
        snapshot.data[name] = converted
    if "people" not in snapshot.data:
        snapshot.data["people"] = [
            row | {"account_id": row["id"], "redirected_to_id": None}
            for row in snapshot.data.get("users", [])
        ]
    if "school_person_roles" not in snapshot.data:
        # historicke snimky pred zavedenim skolnich roli evidovaly jen ucty
        scopes = {
            row["role_code"]: row["school_role_code"]
            for row in snapshot.rows("role_school_scopes")
        }
        scopes["teacher"] = "teacher"
        teachers = {
            row["user_id"]
            for row in snapshot.rows("user_roles")
            if scopes.get(row["role_code"]) == "teacher"
        }
        snapshot.data["school_person_roles"] = [
            {"person_id": row["id"], "role": "teacher"}
            for row in snapshot.rows("people")
            if row.get("account_id") in teachers
        ]
    return snapshot


def capture(
    current: TimetableService, actor: AccessContext, version_id: UUID
) -> TimetableSnapshots:
    snapshot = PlanningSnapshot(current.repo)
    snapshot.one("timetable_versions", id=version_id)
    entity = TimetableSnapshots(
        timetable_version_id=version_id,
        revision=snapshot.revision(),
        data=jsonable_encoder(snapshot.data),
        created_by=actor.user.id,
    )
    current.repo.add(entity)
    current.repo.flush()
    current.access.repo.audit(
        actor,
        "timetable.snapshot_created",
        "timetable_snapshots",
        str(entity.id),
        after={"timetable_version_id": str(version_id), "revision": entity.revision},
        operation="created",
    )
    return entity


class SnapshotRead(DomainRead):
    id: UUID
    timetable_version_id: UUID
    revision: str
    created_by: UUID
    created_at: datetime


def create_snapshot(
    current: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    payload: PlanningCommand,
) -> dict[str, Any]:
    return command(
        current,
        actor,
        payload,
        "snapshot",
        version_id,
        lambda fresh, _snapshot: SnapshotRead.model_validate(
            capture(current, fresh, version_id)
        ),
    )


class EntityDifference(DomainRead):
    entity_type: str
    root_id: UUID | None
    before_id: UUID | None
    after_id: UUID | None
    kind: Literal["added", "removed", "changed"]
    fields: list[str]
    before: dict[str, Any] | None
    after: dict[str, Any] | None


class MetricDifference(DomainRead):
    code: str
    unit: str
    parameters: dict[str, Any]
    before_value: float | None
    after_value: float | None
    delta: float | None
    before_penalty: float | None
    after_penalty: float | None
    before_denominator: float | None
    after_denominator: float | None
    before_status: str | None
    after_status: str | None
    before_weight: float | None
    after_weight: float | None


def compare_metrics(
    aa: Any, bb: Any, origins: dict[tuple[str, UUID], UUID] | None = None
) -> list[MetricDifference]:
    origins = origins or {}

    def metrics_by_key(analysis: Any) -> dict[tuple[str, str], Any]:
        result = {}
        parameter_cache: dict[int, str] = {}
        for metric in analysis.metrics:
            ordinary = not (
                metric.parameters.get("entry_ids")
                or metric.parameters.get("preference_id")
                or metric.code
                in {
                    "cycle_workload_coverage",
                    "transfer_time_insufficient",
                    "transfer_time_unknown",
                }
            )
            params = metric.parameters if ordinary else dict(metric.parameters)
            if params.get("entry_ids"):
                params["entry_ids"] = sorted(
                    str(
                        origins.get(
                            ("timetable_entries", UUID(identity)), UUID(identity)
                        )
                    )
                    for identity in params["entry_ids"]
                )
            if params.get("preference_id"):
                identity = UUID(params["preference_id"])
                params["preference_id"] = str(
                    origins.get(("timetable_preferences", identity), identity)
                )
            if metric.code == "cycle_workload_coverage":
                params["assignment_ids"] = [
                    str(origins.get(("teaching_assignments", identity), identity))
                    for source in metric.sources
                    for identity in source.teaching_assignment_ids
                ]
                params["cycle_week_ids"] = [
                    str(
                        origins.get(
                            ("teaching_cycle_weeks", source.cycle_week_id),
                            source.cycle_week_id,
                        )
                    )
                    for source in metric.sources
                ]
            identity_params = params
            if metric.code in {"transfer_time_insufficient", "transfer_time_unknown"}:
                identity_params = dict(params)
                for name in ("required_seconds", "available_seconds", "occurrences"):
                    identity_params.pop(name, None)
            encoded = parameter_cache.get(id(metric.parameters)) if ordinary else None
            if encoded is None:
                encoded = json.dumps(
                    identity_params, sort_keys=True, separators=(",", ":"), default=str
                )
                if ordinary:
                    parameter_cache[id(metric.parameters)] = encoded
            result[(metric.code, encoded)] = (metric, params)
        return result

    before_metrics, after_metrics = metrics_by_key(aa), metrics_by_key(bb)
    metric_differences = []

    def values(metric: Any) -> tuple[Any, ...]:
        return (
            metric.value,
            metric.penalty,
            metric.denominator,
            metric.status,
            metric.weight,
        )

    changed = {
        key
        for key in before_metrics.keys() | after_metrics.keys()
        if key not in before_metrics
        or key not in after_metrics
        or values(before_metrics[key][0]) != values(after_metrics[key][0])
    }
    # verejne poradi zustava stejne; hashujeme jen skutecne zmenene ukazatele
    for key in sorted(
        changed,
        key=lambda key: content_hash(
            {"code": key[0], "parameters": json.loads(key[1])}
        ),
    ):
        old, params = before_metrics.get(key, (None, None))
        new, new_params = after_metrics.get(key, (None, None))
        metric = new or old
        metric_differences.append(
            MetricDifference(
                code=metric.code,
                unit=metric.unit,
                parameters=params or new_params,
                before_value=old.value if old else None,
                after_value=new.value if new else None,
                delta=new.value - old.value
                if old is not None
                and new is not None
                and old.value is not None
                and new.value is not None
                else None,
                before_penalty=old.penalty if old else None,
                after_penalty=new.penalty if new else None,
                before_denominator=old.denominator if old else None,
                after_denominator=new.denominator if new else None,
                before_status=old.status if old else None,
                after_status=new.status if new else None,
                before_weight=old.weight if old else None,
                after_weight=new.weight if new else None,
            )
        )
    return metric_differences


class SnapshotComparison(DomainRead):
    before_snapshot_id: UUID
    after_snapshot_id: UUID
    before_revision: str
    after_revision: str
    scoring_comparable: bool
    comparability_reasons: list[str]
    lineage_complete: bool
    affected_people_scope: Literal["potentially_affected"] = "potentially_affected"
    affected_teacher_count: int
    affected_student_count: int
    metric_differences: list[MetricDifference]
    total_metric_differences: int
    metric_offset: int
    metric_limit: int
    differences: list[EntityDifference]
    total: int
    offset: int
    limit: int


def compare(
    current: TimetableService,
    left_id: UUID,
    right_id: UUID,
    offset: int,
    limit: int,
    metric_offset: int = 0,
    metric_limit: int = 100,
) -> SnapshotComparison:
    left = current.repo.one("timetable_snapshots", id=left_id)
    right = current.repo.one("timetable_snapshots", id=right_id)
    a, b = (frozen_snapshot(current.repo, r["data"]) for r in (left, right))
    va, vb = (
        s.one("timetable_versions", id=r["timetable_version_id"])
        for s, r in ((a, left), (b, right))
    )
    origins = {}
    for row in current.repo.rows("timetable_origins"):
        origins[(row["entity_type"], row["copy_id"])] = row["root_id"]

    def root(table: str, row: dict[str, Any]) -> UUID:
        return cast(UUID, origins.get((table, row["id"]), row["id"]))

    differences = []
    touched_entries: set[UUID] = set()
    tables = (
        "teaching_assignments",
        "timetable_entries",
        "timetable_preferences",
        "teaching_cycle_weeks",
        "teaching_blocks",
        "teaching_groups",
        "teaching_group_memberships",
        "class_enrollments",
        "teacher_unavailability",
        "room_unavailability",
        "rooms",
        "time_slots",
        "resource_reservations",
        "reservable_resources",
    )
    linked = origins.get(
        ("teaching_plans", va["teaching_plan_id"]), va["teaching_plan_id"]
    ) == origins.get(("teaching_plans", vb["teaching_plan_id"]), vb["teaching_plan_id"])
    for table in tables:

        def rows(
            s: PlanningSnapshot, v: dict[str, Any], table: str = table
        ) -> list[dict[str, Any]]:
            result = s.rows(table)
            if table in {"timetable_entries", "timetable_preferences"}:
                return [r for r in result if r["timetable_version_id"] == v["id"]]
            if table in {"teaching_assignments", "teaching_cycle_weeks"}:
                return [
                    r for r in result if r["teaching_plan_id"] == v["teaching_plan_id"]
                ]
            if table == "time_slots":
                return [r for r in result if r["time_grid_id"] == v["time_grid_id"]]
            if table == "teaching_blocks":
                weeks = {
                    r["id"]
                    for r in s.rows(
                        "teaching_cycle_weeks", teaching_plan_id=v["teaching_plan_id"]
                    )
                }
                return [r for r in result if r["cycle_week_id"] in weeks]
            return result

        before = {root(table, r): r for r in rows(a, va)}
        after = {root(table, r): r for r in rows(b, vb)}

        def normalized(
            s: PlanningSnapshot, row: dict[str, Any] | None, table: str = table
        ) -> dict[str, Any] | None:
            if row is None:
                return None
            data = {
                k: v
                for k, v in row.items()
                if k
                not in {
                    "id",
                    "created_at",
                    "created_by",
                    "updated_at",
                    "updated_by",
                    "timetable_version_id",
                    "teaching_plan_id",
                }
            }
            for field, target in (
                ("teaching_assignment_id", "teaching_assignments"),
                ("cycle_week_id", "teaching_cycle_weeks"),
                ("block_id", "teaching_blocks"),
            ):
                if data.get(field):
                    data[field] = origins.get((target, data[field]), data[field])
            if table == "timetable_preferences" and data.get("parameters"):
                data["parameters"] = dict(data["parameters"])
                value = data["parameters"].get("teaching_assignment_id")
                if value:
                    identity = UUID(str(value))
                    data["parameters"]["teaching_assignment_id"] = str(
                        origins.get(("teaching_assignments", identity), identity)
                    )
            return data

        for identity in sorted(before.keys() | after.keys(), key=str):
            old, new = before.get(identity), after.get(identity)
            x, y = normalized(a, old), normalized(b, new)
            if x == y:
                continue
            fields = sorted(
                k
                for k in (x or {}).keys() | (y or {}).keys()
                if (x or {}).get(k) != (y or {}).get(k)
            )
            differences.append(
                EntityDifference(
                    entity_type=table,
                    root_id=identity,
                    before_id=old["id"] if old else None,
                    after_id=new["id"] if new else None,
                    kind="added"
                    if old is None
                    else "removed"
                    if new is None
                    else "changed",
                    fields=fields,
                    before=jsonable_encoder(old),
                    after=jsonable_encoder(new),
                )
            )
            if table == "timetable_entries":
                touched_entries.update(r["id"] for r in (old, new) if r)
    # slozene klice porovname po normalizaci puvodu
    for table in (
        "teaching_assignment_weeks",
        "teaching_block_members",
        "teaching_cycle_steps",
        "teaching_plan_calendar_weeks",
        "teaching_plan_calendar_days",
        "room_transfer_times",
        "teacher_subject_qualifications",
    ):

        def normalized_rows(
            s: PlanningSnapshot, v: dict[str, Any], table: str = table
        ) -> dict[str, dict[str, Any]]:
            assignments = {
                r["id"]
                for r in s.rows(
                    "teaching_assignments", teaching_plan_id=v["teaching_plan_id"]
                )
            }
            weeks = {
                r["id"]
                for r in s.rows(
                    "teaching_cycle_weeks", teaching_plan_id=v["teaching_plan_id"]
                )
            }
            result = {}
            for row in s.rows(table):
                if (
                    (
                        "teaching_plan_id" in row
                        and row["teaching_plan_id"] != v["teaching_plan_id"]
                    )
                    or (
                        "teaching_assignment_id" in row
                        and row["teaching_assignment_id"] not in assignments
                    )
                    or ("cycle_week_id" in row and row["cycle_week_id"] not in weeks)
                ):
                    continue
                data = {
                    k: val
                    for k, val in row.items()
                    if k not in {"id", "teaching_plan_id", "updated_at", "updated_by"}
                }
                for field, target in (
                    ("teaching_assignment_id", "teaching_assignments"),
                    ("cycle_week_id", "teaching_cycle_weeks"),
                    ("block_id", "teaching_blocks"),
                ):
                    if data.get(field):
                        data[field] = origins.get((target, data[field]), data[field])
                result[content_hash(data)] = data
            return result

        x, y = normalized_rows(a, va), normalized_rows(b, vb)
        for key in sorted(x.keys() ^ y.keys()):
            differences.append(
                EntityDifference(
                    entity_type=table,
                    root_id=None,
                    before_id=None,
                    after_id=None,
                    kind="removed" if key in x else "added",
                    fields=[],
                    before=jsonable_encoder(x.get(key)),
                    after=jsonable_encoder(y.get(key)),
                )
            )
    aa, bb = (
        analyze(current, a, va["id"], limit=1000000),
        analyze(current, b, vb["id"], limit=1000000),
    )
    reasons = []
    if (aa.scope.date_from, aa.scope.date_to) != (bb.scope.date_from, bb.scope.date_to):
        reasons.append("different_period")
    if (
        a.one("teaching_plans", id=va["teaching_plan_id"])["timezone"]
        != b.one("teaching_plans", id=vb["teaching_plan_id"])["timezone"]
    ):
        reasons.append("different_timezone")
    if any(
        d.entity_type
        in {
            "timetable_preferences",
            "room_transfer_times",
            "teacher_subject_qualifications",
        }
        for d in differences
    ):
        reasons.append("different_scoring_rules")
    if any(
        d.entity_type
        in {"time_slots", "teaching_plan_calendar_weeks", "teaching_plan_calendar_days"}
        for d in differences
    ):
        reasons.append("different_calendar_or_grid")
    if any(
        d.entity_type
        in {
            "class_enrollments",
            "teaching_group_memberships",
            "teaching_assignments",
            "teaching_assignment_weeks",
        }
        for d in differences
    ):
        reasons.append("different_population_or_workloads")
    if not aa.complete or not bb.complete:
        reasons.append("incomplete_data")
    if not linked:
        reasons.append("lineage_unavailable")
    affected = [
        r
        for s, v in ((a, va), (b, vb))
        for r in resolved_lessons(s, [v])
        if r["timetable_entry_id"] in touched_entries
        or any(d.entity_type not in {"timetable_entries"} for d in differences)
    ]

    metric_differences = compare_metrics(aa, bb, origins)
    return SnapshotComparison(
        before_snapshot_id=left_id,
        after_snapshot_id=right_id,
        before_revision=left["revision"],
        after_revision=right["revision"],
        scoring_comparable=not reasons,
        comparability_reasons=reasons,
        lineage_complete=linked,
        affected_teacher_count=len({r["teacher_id"] for r in affected}),
        affected_student_count=len(set().union(*(r["students"] for r in affected))),
        metric_differences=metric_differences[
            metric_offset : metric_offset + metric_limit
        ],
        total_metric_differences=len(metric_differences),
        metric_offset=metric_offset,
        metric_limit=metric_limit,
        differences=differences[offset : offset + limit],
        total=len(differences),
        offset=offset,
        limit=limit,
    )
