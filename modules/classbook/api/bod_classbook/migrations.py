from sqlalchemy import Connection, inspect, text


def add_unexcused_resolution(connection: Connection) -> None:
    columns = {
        column["name"]
        for column in inspect(connection).get_columns("attendance_records")
    }
    if "unexcused_by" not in columns:
        connection.execute(
            text(
                "ALTER TABLE attendance_records ADD COLUMN "
                "unexcused_by uuid REFERENCES users(id)"
            )
        )
    if "unexcused_at" not in columns:
        connection.execute(
            text("ALTER TABLE attendance_records ADD COLUMN unexcused_at timestamptz")
        )
    constraints = {
        item["name"]
        for item in inspect(connection).get_check_constraints("attendance_records")
    }
    if "attendance_unexcused_valid" not in constraints:
        connection.execute(
            text(
                "ALTER TABLE attendance_records ADD CONSTRAINT "
                "attendance_unexcused_valid CHECK ("
                "(unexcused_at IS NULL AND unexcused_by IS NULL) OR "
                "(unexcused_at IS NOT NULL AND unexcused_by IS NOT NULL "
                "AND NOT is_excused AND status <> 'present'))"
            )
        )


def future_absence_notices(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE classbook_entries ADD COLUMN IF NOT EXISTS timezone "
            "varchar(100) NOT NULL DEFAULT 'Europe/Prague'"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE absence_excuse_requests "
            "ADD COLUMN IF NOT EXISTS announced_from timestamptz, "
            "ADD COLUMN IF NOT EXISTS announced_to timestamptz"
        )
    )
    if not any(
        item["name"] == "excuse_notice_interval"
        for item in inspect(connection).get_check_constraints("absence_excuse_requests")
    ):
        connection.execute(
            text(
                "ALTER TABLE absence_excuse_requests "
                "ADD CONSTRAINT excuse_notice_interval "
                "CHECK ((announced_from IS NULL AND announced_to IS NULL) OR "
                "(announced_from IS NOT NULL AND announced_to IS NOT NULL "
                "AND announced_from < announced_to))"
            )
        )


def finalize_classbook_contracts(connection: Connection) -> None:
    future_absence_notices(connection)


UPGRADES = (
    add_unexcused_resolution,
    future_absence_notices,
    finalize_classbook_contracts,
)
