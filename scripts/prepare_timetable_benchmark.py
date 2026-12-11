"""pripravi mistni pracovni rozvrh a uplne prostorove podklady pro benchmark."""

import argparse
import json
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5


def identity(name):
    return uuid5(NAMESPACE_URL, f"bod-technical-school-benchmark-1:{name}")


def prepare_campus(repo, actor, add, patch):
    buildings = {row["code"]: row for row in repo.rows("buildings")}
    floors = {}
    for code, name, numbers in [
        ("A", "Všeobecná výuka", [0, 1]),
        ("B", "Odborné učebny", [0, 1, 2]),
        ("C", "Sportovní hala", [0]),
    ]:
        building = buildings.get(code)
        bid = building["id"] if building else identity(f"building:{code}")
        if not building:
            add("buildings", {"id": bid, "code": code, "name": name})
        for number in numbers:
            current = next(
                (
                    f
                    for f in repo.rows("building_floors")
                    if f["building_id"] == bid and f["number"] == number
                ),
                None,
            )
            fid = current["id"] if current else identity(f"floor:{code}:{number}")
            if not current:
                add(
                    "building_floors",
                    {
                        "id": fid,
                        "building_id": bid,
                        "number": number,
                        "name": "Přízemí" if number == 0 else f"{number}. patro",
                        "width": 1200,
                        "height": 800,
                    },
                )
            else:
                patch(
                    "building_floors",
                    {"id": fid},
                    {
                        "width": max(current["width"], 1200),
                        "height": max(current["height"], 800),
                    },
                )
            floors[(code, number)] = fid
    location = {
        "standard": ("A", 0),
        "language": ("A", 1),
        "physics": ("B", 0),
        "chemistry": ("B", 0),
        "computer": ("B", 1),
        "drawing": ("B", 2),
        "gym": ("C", 0),
    }
    rooms = sorted(repo.rows("rooms"), key=lambda row: row["code"])
    counters = Counter()
    for room in rooms:
        if room["room_type_code"] not in location:
            raise ValueError(f"Unconfigured room type: {room['room_type_code']}")
        code, number = location[room["room_type_code"]]
        index = counters[(code, number)]
        counters[(code, number)] += 1
        values = {
            "floor_id": floors[(code, number)],
            "x": 60 + (index % 2) * 560,
            "y": 60 + (index // 2) * 300,
            "width": 460,
            "height": 220,
        }
        patch("rooms", {"id": room["id"]}, values)
        room.update(values)
    model_id = identity("distance-model")
    if not any(row["id"] == model_id for row in repo.rows("room_distance_models")):
        add(
            "room_distance_models",
            {
                "id": model_id,
                "name": "Cvičný areál A, B, C",
                "description": (
                    "Syntetický model pro benchmark. "
                    "Časy nejsou měřením skutečné školy."
                ),
            },
        )
    existing_times = {
        (r["from_room_id"], r["to_room_id"]) for r in repo.rows("room_transfer_times")
    }
    existing_connections = {
        (r["from_room_id"], r["to_room_id"])
        for r in repo.rows("room_connections", distance_model_id=model_id)
    }
    floor_locations = {fid: key for key, fid in floors.items()}
    for first in rooms:
        for second in rooms:
            if first["id"] == second["id"]:
                continue
            a, b = (
                floor_locations[first["floor_id"]],
                floor_locations[second["floor_id"]],
            )
            seconds = (
                60
                if a == b
                else 120 + 60 * abs(a[1] - b[1])
                if a[0] == b[0]
                else 240 + 60 * (a[1] + b[1])
            )
            pair = (first["id"], second["id"])
            if pair not in existing_times:
                add(
                    "room_transfer_times",
                    {
                        "from_room_id": pair[0],
                        "to_room_id": pair[1],
                        "seconds": seconds,
                        "source": "Synthetic benchmark travel time",
                        "updated_by": actor,
                    },
                )
            if pair not in existing_connections:
                add(
                    "room_connections",
                    {
                        "distance_model_id": model_id,
                        "from_room_id": pair[0],
                        "to_room_id": pair[1],
                        "relative_cost": Decimal(seconds) / 60,
                    },
                )

    return model_id, rooms, floors


def copy_plan(
    original, source, source_plan, year, source_id, version_id, model_id, add
):
    from bod_core.users.models import utcnow

    mapping = {
        source_plan["id"]: identity(f"plan:{source_id}"),
        source["id"]: version_id,
    }

    def copy(table, row, **overrides):
        values = dict(row)
        if "id" in values:
            mapping.setdefault(row["id"], identity(f"{source_id}:{table}:{row['id']}"))
        values = {
            key: mapping.get(value, value) if isinstance(value, UUID) else value
            for key, value in values.items()
        }
        for field in ("frozen_at", "published_at"):
            if field in values:
                values[field] = None
        if "created_at" in values:
            values["created_at"] = utcnow()
        values.update(overrides)
        add(table, values)
        return values

    copy(
        "teaching_plans",
        source_plan,
        name=f"Technické lyceum, benchmark 3 tříd ({str(source_id)[:8]})",
    )
    for table in (
        "teaching_cycle_weeks",
        "teaching_cycle_steps",
        "teaching_plan_calendar_weeks",
        "teaching_plan_calendar_days",
        "teaching_assignments",
    ):
        for row in original.rows(table, teaching_plan_id=source_plan["id"]):
            copy(table, row)
    assignment_ids = {
        row["id"]
        for row in original.rows(
            "teaching_assignments", teaching_plan_id=source_plan["id"]
        )
    }
    week_ids = {
        row["id"]
        for row in original.rows(
            "teaching_cycle_weeks", teaching_plan_id=source_plan["id"]
        )
    }
    for row in original.rows("teaching_assignment_weeks"):
        if row["teaching_assignment_id"] in assignment_ids:
            copy("teaching_assignment_weeks", row)
    for row in original.rows("teaching_blocks"):
        if row["cycle_week_id"] in week_ids:
            copy("teaching_blocks", row)
            for member in original.rows("teaching_block_members", block_id=row["id"]):
                copy("teaching_block_members", member)
    version = copy(
        "timetable_versions",
        source,
        name="Benchmark, prázdné plátno",
        status="draft",
        based_on_version_id=source_id,
        distance_model_id=model_id,
        valid_to=min(
            source["valid_to"] or year["ends_on"],
            date(year["starts_on"].year + 1, 7, 1),
        ),
    )
    return version


def prepare_assignments(repo, version, year, rooms, actor, add, patch):
    from bod_timetable.preference_defaults import preference_profile

    version_id = version["id"]
    subjects = {row["id"]: row for row in repo.rows("subjects")}
    groups = {row["id"]: row for row in repo.rows("teaching_groups")}
    assignments = repo.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    # ve druhem rocniku jsou podle planu 2026 vsechny dve hodiny IKT cviceni
    for row in assignments:
        group = groups[row["group_id"]]
        if subjects[row["subject_id"]]["code"] == "IKT" and group["source_class_id"]:
            children = [
                g
                for g in groups.values()
                if g["division_id"]
                and any(
                    d["id"] == g["division_id"]
                    and d["class_id"] == group["source_class_id"]
                    for d in repo.rows("group_divisions")
                )
            ]
            children.sort(key=lambda g: (g["position"] or 0, g["name"]))
            if len(children) != 2:
                raise ValueError("Practical IKT requires exactly two class subgroups.")
            teachers = sorted(
                {
                    a["teacher_id"]
                    for a in assignments
                    if a["subject_id"] == row["subject_id"]
                },
                key=str,
            )
            if len(teachers) < 2:
                raise ValueError("Synchronized IKT requires two teachers.")
            first_teacher = row["teacher_id"]
            second_teacher = next(t for t in teachers if t != first_teacher)
            patch(
                "teaching_assignments",
                {"id": row["id"]},
                {
                    "group_id": children[0]["id"],
                    "teacher_id": first_teacher,
                    "consecutive_periods": 2,
                },
            )
            peer = dict(
                row,
                id=identity(f"{version_id}:ikt-peer"),
                group_id=children[1]["id"],
                teacher_id=second_teacher,
                consecutive_periods=2,
            )
            add("teaching_assignments", peer)
            for load in repo.rows(
                "teaching_assignment_weeks", teaching_assignment_id=row["id"]
            ):
                add(
                    "teaching_assignment_weeks",
                    dict(load, teaching_assignment_id=peer["id"]),
                )
                block_id = identity(f"{version_id}:ikt-block:{load['cycle_week_id']}")
                add(
                    "teaching_blocks",
                    {
                        "id": block_id,
                        "cycle_week_id": load["cycle_week_id"],
                        "name": "IKT, souběžná cvičení",
                    },
                )
                for aid in [row["id"], peer["id"]]:
                    add(
                        "teaching_block_members",
                        {
                            "block_id": block_id,
                            "cycle_week_id": load["cycle_week_id"],
                            "teaching_assignment_id": aid,
                        },
                    )
    assignments = repo.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    for row in assignments:
        required = row["required_room_type_code"] or "standard"
        patch(
            "teaching_assignments",
            {"id": row["id"]},
            {"required_room_type_code": required},
        )
    from bod_school.repository import RosterSnapshot

    roster = RosterSnapshot(repo)
    home_rooms = {row["group_id"] for row in repo.rows("group_home_rooms")}
    roots = sorted(
        [
            g
            for g in groups.values()
            if g["source_class_id"] and g["school_year_id"] == year["id"]
        ],
        key=lambda g: g["name"],
    )
    standard = [room for room in rooms if room["room_type_code"] == "standard"]
    for group, room in zip(roots, standard, strict=False):
        if group["id"] not in home_rooms:
            add("group_home_rooms", {"group_id": group["id"], "room_id": room["id"]})
    qualifications = {
        (row["teacher_id"], row["subject_id"])
        for row in repo.rows("teacher_subject_qualifications")
        if row["status"] == "qualified"
    }
    for row in assignments:
        if (row["teacher_id"], row["subject_id"]) not in qualifications:
            add(
                "teacher_subject_qualifications",
                {
                    "teacher_id": row["teacher_id"],
                    "subject_id": row["subject_id"],
                    "valid_from": year["starts_on"],
                    "status": "qualified",
                    "source": "Synthetic benchmark qualification",
                    "updated_by": actor,
                },
            )
            qualifications.add((row["teacher_id"], row["subject_id"]))
    for rule in preference_profile().rules:
        if rule.requires_target:
            continue
        parameters = dict(rule.parameters)
        if rule.code == "lunch_break":
            parameters.update(
                duration_minutes=45, window_start="11:00:00", window_end="14:00:00"
            )
        if rule.code == "avoid_late_ends":
            parameters["latest_end_by_day"] = {"5": "14:00:00"}
        add(
            "timetable_preferences",
            {
                "id": identity(f"{version_id}:rule:{rule.code}"),
                "timetable_version_id": version_id,
                "code": rule.code,
                "weight": rule.weight,
                "parameters": parameters,
            },
        )
    return roots, roster


def describe_benchmark(repo, version, year, rooms, floors, roots, roster, applied):
    from bod_timetable.repository import PlanningSnapshot, content_hash
    from bod_timetable.room_selection import assignment_rooms

    snapshot = PlanningSnapshot(repo)
    rows = snapshot.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    missing = [
        row["id"] for row in rows if not assignment_rooms(snapshot, version, row)
    ]
    if missing:
        raise ValueError(f"Assignments without a suitable room: {missing}")
    loads = {
        r["teaching_assignment_id"]: r["periods"]
        for r in snapshot.rows("teaching_assignment_weeks")
    }
    teacher_loads = Counter()
    for row in rows:
        teacher_loads[str(row["teacher_id"])] += loads[row["id"]]
    if max(teacher_loads.values()) > 26:
        raise ValueError("Teacher workload exceeds the benchmark limit.")
    classes = {row["id"]: row for row in repo.rows("classes")}
    student_periods = {}
    for group in roots:
        students = roster.students(group["id"], year["starts_on"])
        totals = {
            sum(
                loads[a["id"]]
                for a in rows
                if student in roster.students(a["group_id"], year["starts_on"])
            )
            for student in students
        }
        expected = {1: 32, 2: 33}[classes[group["source_class_id"]]["grade_level"]]
        if totals != {expected}:
            raise ValueError(f"Curriculum mismatch for {group['name']}: {totals}")
        student_periods[group["name"]] = expected
    summary = {
        "profile": "technical-school-2026-v1",
        "source": "https://www.spseplzen.cz/wp-content/uploads/2026/11/ucebni-plan-TL_2026.pdf",
        "synthetic": [
            "teachers",
            "class membership",
            "campus layout",
            "travel times",
        ],
        "version_id": str(version["id"]),
        "plan_id": str(version["teaching_plan_id"]),
        "classes": len(roots),
        "weekly_student_periods": student_periods,
        "assignments": len(rows),
        "weekly_teacher_periods": sum(loads[r["id"]] for r in rows),
        "teachers": len(teacher_loads),
        "teacher_load_range": [
            min(teacher_loads.values()),
            max(teacher_loads.values()),
        ],
        "rooms": len(rooms),
        "room_types": dict(Counter(r["room_type_code"] for r in rooms)),
        "buildings": 3,
        "floors": len(floors),
        "input_hash": content_hash(snapshot.data),
        "applied": applied,
    }
    return summary, snapshot


def prepare(args):
    from bod_core.database import engine
    from bod_timetable.planning_router import service
    from bod_timetable.repository import PlanningSnapshot
    from server.api.router import api_router  # noqa: F401
    from sqlalchemy import insert, update
    from sqlmodel import Session, SQLModel

    if engine.url.host not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("Benchmark preparation requires a local database.")
    tables = SQLModel.metadata.tables
    with Session(engine) as session:
        repo = service(session).repo
        repo.lock_school(shared=False)
        active = repo.rows("timetable_runs")
        if any(run["status"] in {"queued", "running"} for run in active):
            raise ValueError(
                "Wait for active generation before preparing benchmark data."
            )
        original = PlanningSnapshot(repo)
        source = original.one("timetable_versions", id=args.source)
        source_plan = original.one("teaching_plans", id=source["teaching_plan_id"])
        year = original.one("school_years", id=source_plan["school_year_id"])
        actor = source["created_by"]
        version_id = identity(f"version:{args.source}")
        if any(row["id"] == version_id for row in original.rows("timetable_versions")):
            raise ValueError(
                "This source already has a benchmark variant; choose it in the app."
            )

        def add(table, values):
            session.execute(insert(tables[table]).values(**values))

        def patch(table, key, values):
            statement = update(tables[table])
            for field, value in key.items():
                statement = statement.where(tables[table].c[field] == value)
            session.execute(statement.values(**values))

        model_id, rooms, floors = prepare_campus(repo, actor, add, patch)
        version = copy_plan(
            original, source, source_plan, year, args.source, version_id, model_id, add
        )
        roots, roster = prepare_assignments(
            repo, version, year, rooms, actor, add, patch
        )
        summary, snapshot = describe_benchmark(
            repo, version, year, rooms, floors, roots, roster, args.apply
        )
        if args.apply:
            session.commit()
            if args.output:
                args.output.parent.mkdir(parents=True, exist_ok=True)
                args.output.write_text(
                    json.dumps(
                        {"summary": summary, "inputs": snapshot.data},
                        default=str,
                        ensure_ascii=False,
                        indent=2,
                    )
                )
                args.output.chmod(0o600)
        else:
            session.rollback()
        print(json.dumps(summary, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(
        description="Prepare a local, unpublished timetable benchmark."
    )
    parser.add_argument("--source", type=UUID, required=True)
    parser.add_argument(
        "--apply", action="store_true", help="Commit preparation; otherwise roll back."
    )
    parser.add_argument(
        "--output",
        type=Path,
        help="Private snapshot output, written only with --apply.",
    )
    prepare(parser.parse_args())


if __name__ == "__main__":
    main()
