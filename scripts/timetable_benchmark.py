"""rozsiri overeny skolni vzorek bez zapisu do databaze a bez napovedy solveru."""

import argparse
import hashlib
import itertools
import json
import random
from collections import Counter, defaultdict
from copy import deepcopy
from datetime import UTC
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5


def time_patterns(source, assignments, terms, groups, slots):
    positions = {row["id"]: index for index, row in enumerate(slots)}
    divisions = {row["id"]: row["class_id"] for row in source["group_divisions"]}
    daily = defaultdict(set)
    pairs = set()
    for assignment in assignments:
        group = groups[assignment["group_id"]]
        cid = group["source_class_id"] or divisions[group["division_id"]]
        for day in range(1, 6):
            ordered = sorted(
                positions[t["time_slot_id"]]
                for t in terms[assignment["id"]]
                if t["day_of_week"] == day
            )
            daily[(cid, day)].update(ordered)
            if assignment["consecutive_periods"] > 1:
                pairs.update(
                    (a, b)
                    for a, b in zip(ordered, ordered[1:], strict=False)
                    if b == a + 1
                )

    def minute(value):
        return int(value[:2]) * 60 + int(value[3:5])

    intervals = [(minute(row["start_time"]), minute(row["end_time"])) for row in slots]
    valid = []
    for pattern in itertools.permutations(range(len(slots))):
        if any(abs(pattern[a] - pattern[b]) != 1 for a, b in pairs):
            continue
        for occupied in daily.values():
            end, longest = 660, 0
            for start, stop in sorted(intervals[pattern[index]] for index in occupied):
                longest = max(longest, min(start, 840) - max(end, 660))
                end = max(end, stop)
            if max(longest, 840 - max(end, 660)) < 45:
                break
        else:
            valid.append(pattern)
    if not valid:
        raise ValueError("No valid time patterns preserve lunch and practical blocks.")
    random.Random(2026).shuffle(valid)
    return valid


def scale(fixture, solution, copies):
    if not solution.get("complete"):
        raise ValueError("Scaling requires a complete reference solution.")
    if fixture["summary"].get("profile") != "technical-school-2026-v1":
        raise ValueError("Unsupported source curriculum profile.")
    source = fixture["inputs"]
    summary = fixture["summary"]
    version = next(
        r for r in source["timetable_versions"] if r["id"] == summary["version_id"]
    )
    plan = next(
        r for r in source["teaching_plans"] if r["id"] == version["teaching_plan_id"]
    )
    assignments = [
        r for r in source["teaching_assignments"] if r["teaching_plan_id"] == plan["id"]
    ]
    groups = {
        r["id"]: r
        for r in source["teaching_groups"]
        if r["school_year_id"] == plan["school_year_id"]
    }
    terms = {r["teaching_assignment_id"]: r["terms"] for r in solution["replacements"]}

    def identity(key):
        return str(
            uuid5(NAMESPACE_URL, f"bod-scaled-technical-school-1:{copies}:{key}")
        )

    data = {table: [] for table in source}
    vid, pid, week = identity("version"), identity("plan"), identity("week")
    data["school_years"] = [
        r for r in source["school_years"] if r["id"] == plan["school_year_id"]
    ]
    data["subjects"] = source["subjects"]
    data["room_types"] = source["room_types"]
    data["buildings"] = source["buildings"]
    data["building_floors"] = deepcopy(source["building_floors"])
    data["time_grids"] = [
        r for r in source["time_grids"] if r["id"] == version["time_grid_id"]
    ]
    data["time_slots"] = [
        r for r in source["time_slots"] if r["time_grid_id"] == version["time_grid_id"]
    ]
    data["teaching_plans"] = [
        dict(plan, id=pid, name=f"Technical school, {copies * 3} classes")
    ]
    model_id = identity("distance-model")
    data["timetable_versions"] = [
        dict(
            version,
            id=vid,
            teaching_plan_id=pid,
            based_on_version_id=None,
            distance_model_id=model_id,
            name="Cold benchmark",
        )
    ]
    data["teaching_cycle_weeks"] = [
        dict(
            next(
                r
                for r in source["teaching_cycle_weeks"]
                if r["teaching_plan_id"] == plan["id"]
            ),
            id=week,
            teaching_plan_id=pid,
        )
    ]
    data["teaching_cycle_steps"] = [
        dict(r, id=identity("step"), teaching_plan_id=pid, cycle_week_id=week)
        for r in source["teaching_cycle_steps"]
        if r["teaching_plan_id"] == plan["id"]
    ]
    for table in ["teaching_plan_calendar_weeks", "teaching_plan_calendar_days"]:
        data[table] = [
            dict(
                r,
                teaching_plan_id=pid,
                **({"cycle_week_id": week} if "cycle_week_id" in r else {}),
            )
            for r in source[table]
            if r["teaching_plan_id"] == plan["id"]
        ]
    for r in source["timetable_preferences"]:
        if r["timetable_version_id"] == version["id"]:
            data["timetable_preferences"].append(
                dict(r, id=identity("rule:" + r["code"]), timetable_version_id=vid)
            )
    slots = sorted(data["time_slots"], key=lambda row: row["position"])
    slot_positions = {row["id"]: index for index, row in enumerate(slots)}
    patterns = time_patterns(source, assignments, terms, groups, slots)
    teachers, rooms = defaultdict(list), defaultdict(list)
    witness, assignment_classes = [], {}
    loads = {
        r["teaching_assignment_id"]: r["periods"]
        for r in source["teaching_assignment_weeks"]
    }
    by_id = {r["id"]: r for r in source["rooms"]}
    floor_counts = Counter()
    teacher_classes = defaultdict(set)
    for copy in range(copies):

        def mapped(value, index=copy):
            return identity(f"copy:{index}:{value}")

        for table in [
            "classes",
            "group_divisions",
            "teaching_groups",
            "class_enrollments",
            "teaching_group_memberships",
        ]:
            for row in source[table]:
                relevant = (
                    row.get("school_year_id") == plan["school_year_id"]
                    if table in {"classes", "teaching_groups"}
                    else row.get("class_id")
                    in {g["source_class_id"] for g in groups.values()}
                    if table in {"group_divisions", "class_enrollments"}
                    else row.get("group_id") in groups
                )
                if not relevant:
                    continue
                current = deepcopy(row)
                for key in [
                    "id",
                    "class_id",
                    "student_id",
                    "group_id",
                    "source_class_id",
                    "division_id",
                ]:
                    if current.get(key):
                        current[key] = mapped(current[key])
                if current.get("name"):
                    current["name"] += f" ({copy + 1:02})"
                if "class_teacher_id" in current:
                    current["class_teacher_id"] = None
                data[table].append(current)
        for row in assignments:
            scheduled = [
                {
                    **term,
                    "day_of_week": (term["day_of_week"] - 1 + copy) % 5 + 1,
                    "time_slot_id": slots[
                        patterns[copy % len(patterns)][
                            slot_positions[term["time_slot_id"]]
                        ]
                    ]["id"],
                }
                for term in terms[row["id"]]
            ]
            busy = {(term["day_of_week"], term["time_slot_id"]) for term in scheduled}
            pool = teachers[row["subject_id"]]
            teacher = next(
                (
                    t
                    for t in pool
                    if not t["busy"] & busy and t["load"] + loads[row["id"]] <= 24
                ),
                None,
            )
            if teacher is None:
                tid = identity(f"teacher:{row['subject_id']}:{len(pool)}")
                teacher = {"id": tid, "busy": set(), "load": 0}
                pool.append(teacher)
                data["users"].append({"id": tid, "is_active": True})
                data["user_roles"].append({"user_id": tid, "role_code": "teacher"})
                data["teacher_subject_qualifications"].append(
                    {
                        "teacher_id": tid,
                        "subject_id": row["subject_id"],
                        "valid_from": version["valid_from"],
                        "valid_to": None,
                        "status": "qualified",
                        "source": "Synthetic benchmark qualification",
                        "updated_by": plan["created_by"],
                        "updated_at": plan["created_at"],
                    }
                )
            teacher["busy"].update(busy)
            teacher["load"] += loads[row["id"]]
            kind = row["required_room_type_code"]
            pool = rooms[kind]
            blocks = []
            for day in range(1, 6):
                ordered = sorted(
                    [term for term in scheduled if term["day_of_week"] == day],
                    key=lambda term: slot_positions[term["time_slot_id"]],
                )
                size = row["consecutive_periods"]
                blocks.extend(
                    ordered[index : index + size]
                    for index in range(0, len(ordered), size)
                )
            selected_rooms = {}
            for block in blocks:
                occupied = {
                    (term["day_of_week"], term["time_slot_id"]) for term in block
                }
                room = next((r for r in pool if not r["busy"] & occupied), None)
                if room is None:
                    template = by_id[block[0]["room_id"]]
                    rid = identity(f"room:{kind}:{len(pool)}")
                    room = {"id": rid, "busy": set()}
                    pool.append(room)
                    index = floor_counts[template["floor_id"]]
                    floor_counts[template["floor_id"]] += 1
                    data["rooms"].append(
                        dict(
                            template,
                            id=rid,
                            code=f"{kind.upper()[:3]}{len(pool):03}",
                            name=f"{kind} {len(pool)}",
                            x=60 + index % 6 * 560,
                            y=60 + index // 6 * 300,
                        )
                    )
                room["busy"].update(occupied)
                for term in block:
                    selected_rooms[(term["day_of_week"], term["time_slot_id"])] = room[
                        "id"
                    ]
            aid = mapped(row["id"])
            data["teaching_assignments"].append(
                dict(
                    row,
                    id=aid,
                    teaching_plan_id=pid,
                    group_id=mapped(row["group_id"]),
                    teacher_id=teacher["id"],
                )
            )
            data["teaching_assignment_weeks"].append(
                {
                    "teaching_assignment_id": aid,
                    "cycle_week_id": week,
                    "periods": loads[row["id"]],
                }
            )
            group = groups[row["group_id"]]
            cid = group["source_class_id"] or next(
                d["class_id"]
                for d in source["group_divisions"]
                if d["id"] == group["division_id"]
            )
            assignment_classes[aid] = mapped(cid)
            teacher_classes[teacher["id"]].add(mapped(cid))
            for index, term in enumerate(scheduled):
                witness.append(
                    {
                        "id": identity(f"entry:{aid}:{index}"),
                        "timetable_version_id": vid,
                        "teaching_assignment_id": aid,
                        "cycle_week_id": week,
                        "day_of_week": term["day_of_week"],
                        "time_slot_id": term["time_slot_id"],
                        "room_id": selected_rooms[
                            (term["day_of_week"], term["time_slot_id"])
                        ],
                        "is_locked": False,
                    }
                )
        blocks = [
            r
            for r in source["teaching_blocks"]
            if r["cycle_week_id"]
            in {
                w["id"]
                for w in source["teaching_cycle_weeks"]
                if w["teaching_plan_id"] == plan["id"]
            }
        ]
        for row in blocks:
            data["teaching_blocks"].append(
                dict(
                    row,
                    id=mapped(row["id"]),
                    cycle_week_id=week,
                    name=row["name"] + f" ({copy + 1:02})",
                )
            )
            data["teaching_block_members"].extend(
                dict(
                    m,
                    block_id=mapped(m["block_id"]),
                    teaching_assignment_id=mapped(m["teaching_assignment_id"]),
                    cycle_week_id=week,
                )
                for m in source["teaching_block_members"]
                if m["block_id"] == row["id"]
            )
    for floor in data["building_floors"]:
        floor.update(
            width=3480,
            height=max(800, ((floor_counts[floor["id"]] + 5) // 6) * 300 + 120),
        )
    data["room_distance_models"] = [
        {
            "id": model_id,
            "name": "Synthetic campus",
            "description": None,
            "created_at": plan["created_at"],
            "frozen_at": None,
        }
    ]
    floors = {r["id"]: r for r in data["building_floors"]}
    for a in data["rooms"]:
        for b in data["rooms"]:
            if a["id"] == b["id"]:
                continue
            first, second = floors[a["floor_id"]], floors[b["floor_id"]]
            seconds = (
                60
                if first["id"] == second["id"]
                else 180
                if first["building_id"] == second["building_id"]
                else 360
            )
            data["room_transfer_times"].append(
                {
                    "from_room_id": a["id"],
                    "to_room_id": b["id"],
                    "seconds": seconds,
                    "source": "Synthetic benchmark travel time",
                    "updated_by": plan["created_by"],
                    "updated_at": plan["created_at"],
                }
            )
            data["room_connections"].append(
                {
                    "distance_model_id": model_id,
                    "from_room_id": a["id"],
                    "to_room_id": b["id"],
                    "relative_cost": str(seconds / 60),
                }
            )
    parent = {r["id"]: r["id"] for r in data["classes"]}

    def root(cid):
        while parent[cid] != cid:
            cid = parent[cid]
        return cid

    for classes in teacher_classes.values():
        values = sorted(classes)
        for cid in values[1:]:
            parent[root(cid)] = root(values[0])
    details = {
        "profile": "scaled-technical-school-1",
        "source_input_hash": summary["input_hash"],
        "copies": copies,
        "classes": len(data["classes"]),
        "students": len({r["student_id"] for r in data["class_enrollments"]}),
        "teachers": len(data["users"]),
        "weekly_teacher_periods": len(witness),
        "rooms": len(data["rooms"]),
        "room_types": dict(Counter(r["room_type_code"] for r in data["rooms"])),
        "teacher_load_range": [
            min(t["load"] for pool in teachers.values() for t in pool),
            max(t["load"] for pool in teachers.values() for t in pool),
        ],
        "time_patterns": len(patterns),
        "teacher_connected_components": sorted(
            Counter(root(cid) for cid in parent).values()
        ),
        "version_id": vid,
        "plan_id": pid,
        "synthetic": True,
        "scope": (
            "Replicated first- and second-year curriculum. "
            "Not a reconstruction of a real school."
        ),
    }
    details["input_hash"] = hashlib.sha256(
        json.dumps(data, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    return {"summary": details, "inputs": data}, witness


def measure(args):
    import os
    import platform
    import time
    from datetime import datetime
    from importlib.metadata import version
    from uuid import UUID, uuid4

    from bod_core.database import engine
    from bod_timetable.comparison import frozen_snapshot
    from bod_timetable.generation.schemas import GenerationRequest
    from bod_timetable.generation.solver import solve
    from bod_timetable.planning_router import service
    from server.api.router import api_router  # noqa: F401
    from sqlalchemy import text
    from sqlmodel import Session

    fixture = json.loads((args.directory / "inputs.json").read_text())
    actual_hash = hashlib.sha256(
        json.dumps(fixture["inputs"], sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    if actual_hash != fixture["summary"]["input_hash"]:
        raise ValueError("Benchmark inputs changed after preparation.")
    source_root = (
        Path(__file__).resolve().parents[1] / "modules/timetable/api/bod_timetable"
    )
    code_hash = hashlib.sha256()
    for file in sorted(source_root.rglob("*.py")):
        code_hash.update(file.relative_to(source_root).as_posix().encode())
        code_hash.update(file.read_bytes())
    version_id = UUID(fixture["summary"]["version_id"])
    if fixture["inputs"]["timetable_entries"]:
        raise ValueError("Cold benchmark inputs must have an empty timetable.")
    started = time.monotonic()
    first = None
    candidates = 0
    previous_quality = None

    def log(**fields):
        print(
            json.dumps({"seconds": round(time.monotonic() - started, 3), **fields}),
            flush=True,
        )

    def publish(candidate, nodes):
        nonlocal first, candidates, previous_quality
        quality = (
            candidate.complete,
            candidate.placed_periods,
            sum(
                term.room_id is None
                for replacement in candidate.replacements
                for term in replacement.terms
            ),
            candidate.soft_penalty,
        )
        if quality == previous_quality:
            return
        previous_quality = quality
        candidates += 1
        if candidate.complete and first is None:
            first = time.monotonic() - started
        log(
            phase="candidate",
            placed=candidate.placed_periods,
            required=candidate.required_periods,
            complete=candidate.complete,
            penalty=candidate.soft_penalty,
            nodes=nodes,
        )

    with Session(engine) as session:
        session.execute(text("SET TRANSACTION READ ONLY"))
        current = service(session, readonly=True)
        snapshot = frozen_snapshot(current.repo, fixture["inputs"])
        request = GenerationRequest(
            command_id=uuid4(),
            expected_revision=snapshot.revision(),
            mode="full",
            time_limit_seconds=args.seconds,
        )
        status, result, nodes, reason = solve(
            current,
            snapshot,
            version_id,
            request,
            lambda _: args.first_feasible and first is not None,
            publish,
            None,
            1,
            on_phase=lambda phase, cycle: log(phase=phase, cycle=cycle),
        )
        record = {
            "input_hash": fixture["summary"]["input_hash"],
            "solver_source_hash": code_hash.hexdigest(),
            "environment": {
                "python": platform.python_version(),
                "platform": platform.platform(),
                "cpu_count": os.cpu_count(),
                "ortools": version("ortools"),
            },
            "request": request.model_dump(mode="json"),
            "status": status,
            "reason": reason,
            "termination": "first_feasible"
            if args.first_feasible and first is not None
            else reason,
            "duration_seconds": round(time.monotonic() - started, 3),
            "first_feasible_seconds": round(first, 3) if first is not None else None,
            "candidates": candidates,
            "nodes": nodes,
            "complete": result.complete if result else False,
            "penalty": result.soft_penalty if result else None,
            "errors": dict(
                Counter(i.code for i in result.issues if i.severity == "error")
            )
            if result
            else None,
        }
        output = (
            args.directory / "runs" / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
        )
        output.mkdir(parents=True)
        (output / "summary.json").write_text(json.dumps(record, indent=2))
        (output / "summary.json").chmod(0o600)
        if result:
            (output / "result.json").write_text(result.model_dump_json())
            (output / "result.json").chmod(0o600)
        log(phase="finished", **record)
        session.rollback()


def main():
    parser = argparse.ArgumentParser(
        description="Prepare and measure timetable benchmarks."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    builder = commands.add_parser("scale", help="Expand a verified source fixture.")
    builder.add_argument("--input", type=Path, required=True)
    builder.add_argument("--solution", type=Path, required=True)
    builder.add_argument("--copies", type=int, default=14, choices=range(1, 41))
    builder.add_argument("--output", type=Path, required=True)
    runner = commands.add_parser(
        "run", help="Measure a cold input without the reference."
    )
    runner.add_argument("directory", type=Path)
    runner.add_argument("--seconds", type=int, default=60)
    runner.add_argument("--first-feasible", action="store_true")
    args = parser.parse_args()
    if args.command == "run":
        if not 1 <= args.seconds <= 604800:
            parser.error("Seconds must be between 1 and 604800.")
        measure(args)
        return
    fixture, witness = scale(
        json.loads(args.input.read_text()),
        json.loads(args.solution.read_text()),
        args.copies,
    )
    if args.output.exists():
        raise ValueError("Output exists; preserve the previous benchmark.")
    args.output.mkdir(parents=True)
    for name, value in [("inputs.json", fixture), ("reference.json", witness)]:
        path = args.output / name
        path.write_text(json.dumps(value, ensure_ascii=False, indent=2))
        path.chmod(0o600)
    print(json.dumps(fixture["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
