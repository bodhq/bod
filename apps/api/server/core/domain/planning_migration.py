"""Optional planning metadata; existing classes and subjects retain their meaning."""

from sqlalchemy import Connection, inspect, text


def migrate_planning(connection: Connection) -> None:
    for statement in (
        "ALTER TABLE classes ADD COLUMN IF NOT EXISTS grade_level integer",
        "ALTER TABLE subjects ADD COLUMN IF NOT EXISTS "
        "is_vocational boolean NOT NULL DEFAULT false",
        "ALTER TABLE teaching_assignments ADD COLUMN IF NOT EXISTS "
        "consecutive_periods integer NOT NULL DEFAULT 1",
        "ALTER TABLE teaching_assignments ADD COLUMN IF NOT EXISTS "
        "preferred_start_position integer",
    ):
        connection.execute(text(statement))
    for table, name, condition in (
        ("classes", "classes_grade_valid", "grade_level BETWEEN 1 AND 13"),
        (
            "teaching_assignments",
            "assignments_consecutive_valid",
            "consecutive_periods BETWEEN 1 AND 16",
        ),
        (
            "teaching_assignments",
            "assignments_start_valid",
            "preferred_start_position > 0",
        ),
    ):
        if not any(
            check["name"] == name
            for check in inspect(connection).get_check_constraints(table)
        ):
            connection.execute(
                text(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({condition})")
            )
