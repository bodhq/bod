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


UPGRADES = (add_unexcused_resolution,)
