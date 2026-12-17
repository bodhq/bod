from collections.abc import Callable

from sqlalchemy import Connection, inspect, text
from sqlmodel import SQLModel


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


def extra_lesson_links(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE classbook_entries ADD COLUMN IF NOT EXISTS extra_lesson_id "
            "uuid REFERENCES timetable_extra_lessons(id)"
        )
    )
    inspector = inspect(connection)
    if not any(
        item["column_names"] == ["extra_lesson_id"]
        for item in inspector.get_unique_constraints("classbook_entries")
    ):
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_classbook_extra_lesson_unique "
                "ON classbook_entries (extra_lesson_id)"
            )
        )
    if not any(
        item["name"] == "ck_classbook_entry_single_lesson_source"
        for item in inspector.get_check_constraints("classbook_entries")
    ):
        connection.execute(
            text(
                "ALTER TABLE classbook_entries ADD CONSTRAINT "
                "ck_classbook_entry_single_lesson_source CHECK "
                "(lesson_occurrence_id IS NULL OR extra_lesson_id IS NULL)"
            )
        )


def absence_deadline_policies(connection: Connection) -> None:
    SQLModel.metadata.tables["classbook_absence_deadline_policies"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_absence_deadline_policy() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Absence deadline policies are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_absence_deadline_policy "
            "ON classbook_absence_deadline_policies"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_absence_deadline_policy "
            "BEFORE UPDATE OR DELETE ON classbook_absence_deadline_policies "
            "FOR EACH ROW EXECUTE FUNCTION bod_guard_absence_deadline_policy()"
        )
    )


def absence_deadline_policy_versions(connection: Connection) -> None:
    table = "classbook_absence_deadline_policies"
    connection.execute(
        text(
            "ALTER TABLE classbook_absence_deadline_policies "
            "ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE classbook_absence_deadline_policies "
            "ALTER COLUMN reminder_days_before DROP NOT NULL, "
            "ALTER COLUMN escalation_days_after DROP NOT NULL"
        )
    )
    inspector = inspect(connection)
    for constraint in inspector.get_unique_constraints(table):
        if constraint["column_names"] == ["effective_from"]:
            constraint_name = constraint["name"]
            if constraint_name is None:
                raise RuntimeError("Unikátnost pravidla nemá jméno constraintu.")
            name = connection.dialect.identifier_preparer.quote(constraint_name)
            connection.execute(text(f"ALTER TABLE {table} DROP CONSTRAINT {name}"))
    if not any(
        set(constraint["column_names"]) == {"effective_from", "version"}
        for constraint in inspect(connection).get_unique_constraints(table)
    ):
        connection.execute(
            text(
                "ALTER TABLE classbook_absence_deadline_policies ADD CONSTRAINT "
                "uq_absence_policy_date_version UNIQUE (effective_from, version)"
            )
        )
    for check in inspect(connection).get_check_constraints(table):
        expression = check["sqltext"]
        if (
            "submission_days" in expression
            and "reminder_days_before" not in expression
            and check["name"] != "ck_absence_policy_submission_days"
        ):
            check_name = check["name"]
            if check_name is None:
                raise RuntimeError("Kontrola pravidla nemá jméno constraintu.")
            name = connection.dialect.identifier_preparer.quote(check_name)
            connection.execute(text(f"ALTER TABLE {table} DROP CONSTRAINT {name}"))
    checks = {item["name"] for item in inspect(connection).get_check_constraints(table)}
    for name, expression in (
        ("ck_absence_policy_version", "version > 0"),
        ("ck_absence_policy_submission_days", "submission_days BETWEEN 0 AND 365"),
    ):
        if name not in checks:
            connection.execute(
                text(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({expression})")
            )


def excuse_item_submission_time(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE absence_excuse_items ADD COLUMN IF NOT EXISTS "
            "submitted_at timestamptz"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE absence_excuse_items ALTER COLUMN submitted_at "
            "SET DEFAULT now()"
        )
    )


def class_teacher_delegations(connection: Connection) -> None:
    SQLModel.metadata.tables["classbook_teacher_delegations"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_classbook_delegation() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF TG_OP = 'DELETE' OR OLD.revoked_at IS NOT NULL "
            "OR NEW.revoked_at IS NULL OR NEW.revoked_by IS NULL "
            "OR (to_jsonb(NEW) - 'revoked_at' - 'revoked_by') <> "
            "(to_jsonb(OLD) - 'revoked_at' - 'revoked_by') THEN "
            "RAISE EXCEPTION 'Delegation is immutable except for revocation' "
            "USING ERRCODE = '23514'; END IF; RETURN NEW; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_classbook_delegation "
            "ON classbook_teacher_delegations"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_classbook_delegation BEFORE UPDATE OR DELETE "
            "ON classbook_teacher_delegations FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_classbook_delegation()"
        )
    )


def classbook_period_snapshots(connection: Connection) -> None:
    SQLModel.metadata.tables["classbook_period_snapshots"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_classbook_period_snapshot() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Classbook period snapshots are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_classbook_period_snapshot "
            "ON classbook_period_snapshots"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_classbook_period_snapshot "
            "BEFORE UPDATE OR DELETE "
            "ON classbook_period_snapshots FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_classbook_period_snapshot()"
        )
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    add_unexcused_resolution,
    future_absence_notices,
    finalize_classbook_contracts,
    extra_lesson_links,
    absence_deadline_policies,
    absence_deadline_policy_versions,
    excuse_item_submission_time,
    class_teacher_delegations,
    classbook_period_snapshots,
)


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["classbook"]["tables"])


UPGRADES = UPGRADES + (stable_person_references,)
