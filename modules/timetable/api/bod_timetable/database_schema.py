from pathlib import Path

from bod_core.database_schema import exclusion, history
from sqlalchemy import Connection, text


def initialize(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE timetable_versions ADD COLUMN IF NOT EXISTS "
            "is_fully_replaced boolean NOT NULL DEFAULT false"
        )
    )
    exclusion(
        connection,
        "time_slots",
        "ex_time_slots",
        "time_grid_id WITH =, numrange(extract(epoch FROM start_time), "
        "extract(epoch FROM end_time), '[)') WITH &&",
        "",
    )
    exclusion(
        connection,
        "timetable_versions",
        "ex_published_versions",
        "daterange(valid_from, valid_to, '[)') WITH &&",
        " WHERE (status IN ('published', 'archived') AND NOT is_fully_replaced)",
    )
    history(
        connection,
        Path(__file__).with_name("history.sql"),
        "bod_guard_timetable_history",
        [
            "teaching_plans",
            "teaching_assignments",
            "teaching_cycle_weeks",
            "teaching_cycle_steps",
            "teaching_plan_calendar_weeks",
            "teaching_plan_calendar_days",
            "teaching_assignment_weeks",
            "teaching_blocks",
            "teaching_block_members",
            "timetable_versions",
            "timetable_entries",
            "timetable_preferences",
            "time_grids",
            "time_slots",
            "lesson_occurrences",
        ],
    )
