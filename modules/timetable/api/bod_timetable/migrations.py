"""Append-only owned upgrades after the original schema baseline."""

from collections.abc import Callable

from sqlalchemy import Connection, inspect, text
from sqlmodel import SQLModel

from .database_schema import initialize
from .models import TimetableCommands


def planning_contracts(connection: Connection) -> None:
    inspector = inspect(connection)
    for constraint in inspector.get_check_constraints("teaching_assignment_weeks"):
        if constraint["name"] == "assignment_weeks_periods_positive":
            connection.execute(
                text(
                    "ALTER TABLE teaching_assignment_weeks "
                    "DROP CONSTRAINT assignment_weeks_periods_positive"
                )
            )
    if not any(
        item["name"] == "assignment_weeks_periods_nonnegative"
        for item in inspect(connection).get_check_constraints(
            "teaching_assignment_weeks"
        )
    ):
        connection.execute(
            text(
                "ALTER TABLE teaching_assignment_weeks "
                "ADD CONSTRAINT assignment_weeks_periods_nonnegative "
                "CHECK (periods >= 0)"
            )
        )
    for unique in inspector.get_unique_constraints("timetable_preferences"):
        if set(unique["column_names"]) == {"timetable_version_id", "code"}:
            if unique["name"] is None:
                raise RuntimeError("Unikátnost preference nemá jméno constraintu.")
            name = connection.dialect.identifier_preparer.quote(unique["name"])
            connection.execute(
                text(f"ALTER TABLE timetable_preferences DROP CONSTRAINT {name}")
            )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_timetable_preferences_version_code "
            "ON timetable_preferences (timetable_version_id, code)"
        )
    )
    SQLModel.metadata.tables[TimetableCommands.__tablename__].create(
        connection, checkfirst=True
    )


def planning_workflows(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE teaching_plans ADD COLUMN IF NOT EXISTS timezone "
            "varchar(100) NOT NULL DEFAULT 'Europe/Prague'"
        )
    )
    for name in (
        "timetable_operations",
        "timetable_origins",
        "timetable_snapshots",
        "timetable_runs",
        "timetable_change_requests",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def assignment_request_contracts(connection: Connection) -> None:
    SQLModel.metadata.tables["teaching_assignment_requests"].create(
        connection, checkfirst=True
    )
    for code, description in (
        ("timetable.assignment.request", "Podávat požadavky na přidělení výuky"),
        ("timetable.assignment.review", "Rozhodovat o požadavcích na přidělení výuky"),
    ):
        connection.execute(
            text(
                "INSERT INTO permissions (code, description) "
                "VALUES (:code, :description) "
                "ON CONFLICT (code) DO NOTHING"
            ),
            {"code": code, "description": description},
        )


def calendar_subscription_contracts(connection: Connection) -> None:
    for name in ("timetable_calendar_subscriptions", "timetable_calendar_revisions"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    connection.execute(text("CREATE SEQUENCE IF NOT EXISTS bod_calendar_sequence"))
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_calendar_touch() RETURNS trigger
            LANGUAGE plpgsql AS $$
            DECLARE data jsonb; identity uuid; kind text;
            BEGIN
                PERFORM pg_advisory_xact_lock(7463812043);
                IF TG_OP = 'DELETE' THEN data := to_jsonb(OLD);
                ELSE data := to_jsonb(NEW); END IF;
                IF TG_TABLE_NAME = 'lesson_changes' THEN
                    identity := (data->>'lesson_occurrence_id')::uuid;
                    kind := 'lesson_occurrences';
                ELSE
                    identity := (data->>'id')::uuid;
                    kind := TG_TABLE_NAME;
                END IF;
                INSERT INTO timetable_calendar_revisions
                    (entity_type, entity_id, sequence, changed_at)
                VALUES
                    (kind, identity, nextval('bod_calendar_sequence'),
                     clock_timestamp())
                ON CONFLICT (entity_type, entity_id) DO UPDATE
                SET sequence = EXCLUDED.sequence, changed_at = EXCLUDED.changed_at;
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    for table in (
        "timetable_versions",
        "lesson_occurrences",
        "lesson_changes",
        "teaching_groups",
        "subjects",
        "rooms",
    ):
        connection.execute(
            text(f"DROP TRIGGER IF EXISTS bod_calendar_touch ON {table}")
        )
        connection.execute(
            text(
                "CREATE TRIGGER bod_calendar_touch AFTER INSERT OR UPDATE OR DELETE "
                f"ON {table} "
                "FOR EACH ROW EXECUTE FUNCTION bod_calendar_touch()"
            )
        )


def occurrence_transfer_contracts(connection: Connection) -> None:
    SQLModel.metadata.tables["timetable_occurrence_transfers"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_occurrence_transfer() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF TG_OP <> 'INSERT' THEN
                    RAISE EXCEPTION 'Occurrence transfer is immutable'
                        USING ERRCODE='23514';
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM lesson_occurrences
                    WHERE id = NEW.lesson_occurrence_id
                ) THEN
                    RAISE EXCEPTION 'Occurrence not found'
                        USING ERRCODE='23514';
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM lesson_occurrences occurrence
                    JOIN timetable_entries src_entry
                      ON src_entry.id = occurrence.timetable_entry_id
                    JOIN teaching_assignments source_assignment
                      ON source_assignment.id = src_entry.teaching_assignment_id
                    JOIN timetable_versions source_version
                      ON source_version.id = src_entry.timetable_version_id
                    JOIN teaching_plans source_plan
                      ON source_plan.id = source_version.teaching_plan_id
                    JOIN timetable_entries dst_entry
                      ON dst_entry.id = NEW.timetable_entry_id
                    JOIN teaching_assignments target_assignment
                      ON target_assignment.id = dst_entry.teaching_assignment_id
                    JOIN timetable_versions target_version
                      ON target_version.id = dst_entry.timetable_version_id
                    JOIN teaching_plans target_plan
                      ON target_plan.id = target_version.teaching_plan_id
                    JOIN school_years target_year
                      ON target_year.id = target_plan.school_year_id
                    WHERE occurrence.id = NEW.lesson_occurrence_id
                      AND target_version.status = 'draft'
                      AND target_version.valid_from <= NEW.scheduled_date
                      AND target_year.starts_on <= NEW.scheduled_date
                      AND NEW.scheduled_date < target_year.ends_on
                      AND (target_version.valid_to IS NULL OR
                           NEW.scheduled_date < target_version.valid_to)
                      AND source_plan.school_year_id = target_plan.school_year_id
                      AND source_plan.timezone = target_plan.timezone
                      AND source_assignment.group_id = target_assignment.group_id
                      AND source_assignment.subject_id = target_assignment.subject_id
                      AND dst_entry.day_of_week =
                          EXTRACT(ISODOW FROM NEW.scheduled_date)::integer
                      AND EXISTS (
                          SELECT 1 FROM teaching_plan_calendar_weeks calendar_week
                          WHERE calendar_week.teaching_plan_id = target_plan.id
                            AND calendar_week.week_starts_on = NEW.scheduled_date -
                                (EXTRACT(ISODOW FROM NEW.scheduled_date)::integer - 1)
                            AND calendar_week.cycle_week_id = dst_entry.cycle_week_id
                      )
                      AND COALESCE(
                          (SELECT calendar_day.is_teaching_day
                           FROM teaching_plan_calendar_days calendar_day
                           WHERE calendar_day.teaching_plan_id = target_plan.id
                             AND calendar_day.calendar_date = NEW.scheduled_date),
                          EXTRACT(ISODOW FROM NEW.scheduled_date) < 6
                      )
                ) THEN
                    RAISE EXCEPTION 'Occurrence transfer changes identity'
                        USING ERRCODE='23514';
                END IF;
                IF EXISTS (
                    SELECT 1 FROM lesson_changes lesson_change
                    JOIN time_slots previous_slot
                      ON previous_slot.id = lesson_change.replacement_time_slot_id
                    JOIN timetable_entries target_entry
                      ON target_entry.id = NEW.timetable_entry_id
                    JOIN timetable_versions target_version
                      ON target_version.id = target_entry.timetable_version_id
                    WHERE lesson_change.lesson_occurrence_id = NEW.lesson_occurrence_id
                      AND NOT EXISTS (
                          SELECT 1 FROM time_slots target_slot
                          WHERE target_slot.time_grid_id = target_version.time_grid_id
                            AND target_slot.start_time = previous_slot.start_time
                            AND target_slot.end_time = previous_slot.end_time
                      )
                ) THEN
                    RAISE EXCEPTION 'Substitution slot unavailable in target grid'
                        USING ERRCODE='23514';
                END IF;
                IF EXISTS (
                    SELECT 1 FROM lesson_occurrences
                    WHERE timetable_entry_id = NEW.timetable_entry_id
                      AND scheduled_date = NEW.scheduled_date
                ) THEN
                    RAISE EXCEPTION 'Target occurrence already exists'
                        USING ERRCODE='23514';
                END IF;
                IF EXISTS (
                    SELECT 1 FROM lesson_occurrences occurrence
                    JOIN timetable_entries src_entry
                      ON src_entry.id = occurrence.timetable_entry_id
                    JOIN timetable_entries dst_entry
                      ON dst_entry.id = NEW.timetable_entry_id
                    WHERE occurrence.id = NEW.lesson_occurrence_id
                      AND src_entry.timetable_version_id =
                          dst_entry.timetable_version_id
                ) THEN
                    RAISE EXCEPTION 'Occurrence already belongs to version'
                        USING ERRCODE='23514';
                END IF;
                IF EXISTS (
                    SELECT 1 FROM timetable_occurrence_transfers transfer
                    JOIN timetable_entries existing
                      ON existing.id = transfer.timetable_entry_id
                    JOIN timetable_entries dst_entry
                      ON dst_entry.id = NEW.timetable_entry_id
                    WHERE transfer.lesson_occurrence_id = NEW.lesson_occurrence_id
                      AND existing.timetable_version_id = dst_entry.timetable_version_id
                ) THEN
                    RAISE EXCEPTION 'Occurrence already mapped in version'
                        USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_transfer "
            "ON timetable_occurrence_transfers"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_transfer BEFORE INSERT OR UPDATE OR DELETE "
            "ON timetable_occurrence_transfers FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_occurrence_transfer()"
        )
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_transferred_occurrence()
            RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF EXISTS (
                    SELECT 1 FROM timetable_occurrence_transfers
                    WHERE timetable_entry_id = NEW.timetable_entry_id
                      AND scheduled_date = NEW.scheduled_date
                ) THEN
                    RAISE EXCEPTION 'Occurrence already transferred'
                        USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    connection.execute(
        text("DROP TRIGGER IF EXISTS bod_guard_transfer_target ON lesson_occurrences")
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_transfer_target BEFORE INSERT ON "
            "lesson_occurrences FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_transferred_occurrence()"
        )
    )


def full_replacement_contracts(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE timetable_versions ADD COLUMN IF NOT EXISTS "
            "is_fully_replaced boolean NOT NULL DEFAULT false"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE timetable_versions "
            "DROP CONSTRAINT IF EXISTS ex_published_versions"
        )
    )
    if not any(
        item["name"] == "ck_timetable_versions_fully_replaced_archived"
        for item in inspect(connection).get_check_constraints("timetable_versions")
    ):
        connection.execute(
            text(
                "ALTER TABLE timetable_versions ADD CONSTRAINT "
                "ck_timetable_versions_fully_replaced_archived "
                "CHECK (NOT is_fully_replaced OR status = 'archived')"
            )
        )
    initialize(connection)


def occurrence_retirement_contracts(connection: Connection) -> None:
    SQLModel.metadata.tables["timetable_occurrence_retirements"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_occurrence_retirement() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF TG_OP <> 'INSERT' THEN
                    RAISE EXCEPTION 'Occurrence retirement is immutable'
                        USING ERRCODE='23514';
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM lesson_occurrences occurrence
                    WHERE occurrence.id = NEW.lesson_occurrence_id
                      AND (
                          (occurrence.timetable_entry_id = NEW.source_entry_id
                           AND occurrence.scheduled_date = NEW.source_scheduled_date)
                          OR EXISTS (
                              SELECT 1 FROM timetable_occurrence_transfers transfer
                              WHERE transfer.lesson_occurrence_id = occurrence.id
                                AND transfer.timetable_entry_id = NEW.source_entry_id
                                AND transfer.scheduled_date = NEW.source_scheduled_date
                          )
                      )
                ) OR NOT EXISTS (
                    SELECT 1 FROM timetable_entries source_entry
                    JOIN timetable_versions source_version
                      ON source_version.id = source_entry.timetable_version_id
                    JOIN teaching_plans source_plan
                      ON source_plan.id = source_version.teaching_plan_id
                    JOIN timetable_versions replacement
                      ON replacement.id = NEW.replacement_version_id
                    JOIN teaching_plans replacement_plan
                      ON replacement_plan.id = replacement.teaching_plan_id
                    WHERE source_entry.id = NEW.source_entry_id
                      AND replacement.status = 'draft'
                      AND replacement.valid_from <= NEW.source_scheduled_date
                      AND (replacement.valid_to IS NULL OR
                           NEW.source_scheduled_date < replacement.valid_to)
                      AND source_plan.school_year_id = replacement_plan.school_year_id
                ) THEN
                    RAISE EXCEPTION 'Invalid occurrence retirement'
                        USING ERRCODE='23514';
                END IF;
                IF EXISTS (
                    SELECT 1 FROM timetable_occurrence_transfers transfer
                    JOIN timetable_entries entry
                      ON entry.id = transfer.timetable_entry_id
                    WHERE transfer.lesson_occurrence_id = NEW.lesson_occurrence_id
                      AND entry.timetable_version_id = NEW.replacement_version_id
                ) THEN
                    RAISE EXCEPTION 'Occurrence already transferred to replacement'
                        USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_retirement "
            "ON timetable_occurrence_retirements"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_retirement BEFORE INSERT OR UPDATE OR DELETE "
            "ON timetable_occurrence_retirements FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_occurrence_retirement()"
        )
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_retired_transfer() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF EXISTS (
                    SELECT 1 FROM timetable_occurrence_retirements
                    WHERE lesson_occurrence_id = NEW.lesson_occurrence_id
                ) THEN
                    RAISE EXCEPTION 'Retired occurrence cannot be transferred'
                        USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_retired_transfer "
            "ON timetable_occurrence_transfers"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_retired_transfer BEFORE INSERT "
            "ON timetable_occurrence_transfers FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_retired_transfer()"
        )
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_retired_change() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF TG_OP = 'UPDATE' AND
                   NEW.lesson_occurrence_id <> OLD.lesson_occurrence_id THEN
                    RAISE EXCEPTION 'Lesson change identity is immutable'
                        USING ERRCODE='23514';
                END IF;
                IF TG_OP <> 'INSERT' AND EXISTS (
                    SELECT 1 FROM timetable_occurrence_retirements
                    WHERE lesson_occurrence_id = OLD.lesson_occurrence_id
                ) THEN
                    RAISE EXCEPTION 'Retired occurrence change is immutable'
                        USING ERRCODE='23514';
                END IF;
                IF TG_OP <> 'DELETE' AND EXISTS (
                    SELECT 1 FROM timetable_occurrence_retirements
                    WHERE lesson_occurrence_id = NEW.lesson_occurrence_id
                ) THEN
                    RAISE EXCEPTION 'Retired occurrence change is immutable'
                        USING ERRCODE='23514';
                END IF;
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )
    connection.execute(
        text("DROP TRIGGER IF EXISTS bod_guard_retired_change ON lesson_changes")
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_retired_change BEFORE INSERT OR UPDATE OR DELETE "
            "ON lesson_changes FOR EACH ROW EXECUTE FUNCTION bod_guard_retired_change()"
        )
    )


def extra_lesson_contracts(connection: Connection) -> None:
    for name in ("timetable_extra_lessons", "timetable_extra_lesson_decisions"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    for code, description in (
        ("timetable.extra.request", "Navrhovat mimořádnou výuku"),
        ("timetable.extra.review", "Rozhodovat o mimořádné výuce"),
    ):
        connection.execute(
            text(
                "INSERT INTO permissions (code, description) "
                "VALUES (:code, :description) "
                "ON CONFLICT (code) DO NOTHING"
            ),
            {"code": code, "description": description},
        )
    calendar_extra_reversion(connection)
    connection.execute(
        text("DROP TRIGGER IF EXISTS bod_guard_extra ON timetable_extra_lessons")
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_extra BEFORE INSERT OR UPDATE OR DELETE "
            "ON timetable_extra_lessons FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_extra_lesson()"
        )
    )
    connection.execute(
        text("DROP TRIGGER IF EXISTS bod_calendar_touch ON timetable_extra_lessons")
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_calendar_touch AFTER INSERT OR UPDATE OR DELETE "
            "ON timetable_extra_lessons FOR EACH ROW "
            "EXECUTE FUNCTION bod_calendar_touch()"
        )
    )
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_extra_decision() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'Extra lesson decision history is immutable'
                    USING ERRCODE='23514';
            END;
            $$
            """
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_extra_decision "
            "ON timetable_extra_lesson_decisions"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_extra_decision BEFORE UPDATE OR DELETE "
            "ON timetable_extra_lesson_decisions FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_extra_decision()"
        )
    )


def finalize_planning_contracts(connection: Connection) -> None:
    planning_workflows(connection)


def generation_outcomes(connection: Connection) -> None:
    for definition in (
        "error_context jsonb",
        "termination_reason varchar(100)",
        "accepted_at timestamptz",
        "accepted_operation_id uuid REFERENCES timetable_operations(id)",
    ):
        connection.execute(
            text(f"ALTER TABLE timetable_runs ADD COLUMN IF NOT EXISTS {definition}")
        )
    connection.execute(
        text(
            "WITH accepted AS (SELECT entity_id, min(created_at) AS accepted_at "
            "FROM audit_events WHERE event_code='timetable.generation_accepted' "
            "AND entity_type='timetable_runs' GROUP BY entity_id) "
            "UPDATE timetable_runs SET accepted_at=accepted.accepted_at "
            "FROM accepted WHERE accepted.entity_id=timetable_runs.id::text "
            "AND timetable_runs.accepted_at IS NULL"
        )
    )


def bound_historical_version_ends(connection: Connection) -> None:
    invalid = connection.execute(
        text(
            "SELECT version.id FROM timetable_versions version "
            "JOIN teaching_plans plan ON plan.id = version.teaching_plan_id "
            "JOIN school_years year ON year.id = plan.school_year_id "
            "WHERE version.status IN ('published', 'archived') "
            "AND NOT version.is_fully_replaced AND version.valid_to IS NULL "
            "AND (version.valid_from IS NULL OR version.valid_from < year.starts_on "
            "OR version.valid_from >= year.ends_on) "
            "LIMIT 1"
        )
    ).first()
    if invalid:
        raise RuntimeError("Publikovaná varianta má neplatnou platnost školního roku.")
    connection.execute(
        text("ALTER TABLE timetable_versions DISABLE TRIGGER guard_er_history")
    )
    connection.execute(
        text(
            "WITH bounded AS (UPDATE timetable_versions version "
            "SET valid_to = year.ends_on FROM teaching_plans plan "
            "JOIN school_years year ON year.id = plan.school_year_id "
            "WHERE version.teaching_plan_id = plan.id "
            "AND version.status IN ('published', 'archived') "
            "AND NOT version.is_fully_replaced AND version.valid_to IS NULL "
            "RETURNING version.id, version.valid_to) "
            "INSERT INTO audit_events "
            "(id, actor_user_id, actor_role_code, operation, event_code, "
            "entity_type, entity_id, before_data, after_data, created_at) "
            "SELECT gen_random_uuid(), NULL, NULL, 'updated', "
            "'timetable.version_end_normalized', 'timetable_versions', id::text, "
            "jsonb_build_object('valid_to', NULL), "
            "jsonb_build_object('valid_to', valid_to), now() FROM bounded"
        )
    )
    connection.execute(
        text("ALTER TABLE timetable_versions ENABLE TRIGGER guard_er_history")
    )


def timetable_read_grants(connection: Connection) -> None:
    SQLModel.metadata.tables["timetable_read_grants"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_timetable_read_grant() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF TG_OP = 'DELETE' OR OLD.revoked_at IS NOT NULL "
            "OR NEW.revoked_at IS NULL OR NEW.revoked_by IS NULL "
            "OR (to_jsonb(NEW) - 'revoked_at' - 'revoked_by') <> "
            "(to_jsonb(OLD) - 'revoked_at' - 'revoked_by') THEN "
            "RAISE EXCEPTION 'Timetable read grant is immutable except for revocation' "
            "USING ERRCODE = '23514'; END IF; RETURN NEW; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_timetable_read_grant "
            "ON timetable_read_grants"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_timetable_read_grant BEFORE UPDATE OR DELETE "
            "ON timetable_read_grants FOR EACH ROW EXECUTE FUNCTION "
            "bod_guard_timetable_read_grant()"
        )
    )


def calendar_teaching_impacts(connection: Connection) -> None:
    SQLModel.metadata.tables["timetable_calendar_impacts"].create(
        connection, checkfirst=True
    )


def generation_search_progress(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE timetable_runs ADD COLUMN IF NOT EXISTS search_progress jsonb"
        )
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    initialize,
    planning_contracts,
    planning_workflows,
    finalize_planning_contracts,
    generation_outcomes,
    assignment_request_contracts,
    calendar_subscription_contracts,
    occurrence_transfer_contracts,
    full_replacement_contracts,
    occurrence_retirement_contracts,
    extra_lesson_contracts,
    bound_historical_version_ends,
    timetable_read_grants,
    calendar_teaching_impacts,
    generation_search_progress,
)


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["timetable"]["tables"])


UPGRADES = UPGRADES + (stable_person_references,)


def assignment_fixed_equipment(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE teaching_assignments ADD COLUMN IF NOT EXISTS "
            "required_fixed_equipment jsonb NOT NULL DEFAULT '{}'::jsonb"
        )
    )


UPGRADES = UPGRADES + (assignment_fixed_equipment,)


def calendar_impact_occurrence_scope(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE timetable_calendar_impacts "
            "ADD COLUMN IF NOT EXISTS occurrence_id uuid"
        )
    )
    connection.execute(text("DROP INDEX IF EXISTS uq_calendar_teaching_impact_active"))
    connection.execute(
        text(
            "CREATE UNIQUE INDEX uq_calendar_teaching_impact_active "
            "ON timetable_calendar_impacts (event_id, occurrence_id) "
            "WHERE status = 'applied' AND occurrence_id IS NOT NULL"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_calendar_teaching_impact_base_active "
            "ON timetable_calendar_impacts (event_id) "
            "WHERE status = 'applied' AND occurrence_id IS NULL"
        )
    )


UPGRADES = UPGRADES + (calendar_impact_occurrence_scope,)


def calendar_history(connection: Connection) -> None:
    from bod_core.audit.models import AuditEvent
    from sqlalchemy import select

    from .calendar_history import record_history

    for name in ("timetable_lesson_change_history", "timetable_calendar_archives"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    events = SQLModel.metadata.tables["audit_events"]
    query = (
        select(events)
        .where(events.c.entity_type.in_(["lesson_changes", "timetable_versions"]))
        .order_by(events.c.created_at, events.c.id)
        .execution_options(yield_per=500)
    )
    for row in connection.execute(query).mappings():
        record_history(connection, AuditEvent.model_validate(dict(row)))


UPGRADES = UPGRADES + (calendar_history,)


def calendar_student_identity(connection: Connection) -> None:
    from bod_core.people.migrations import person_references

    # nejednoznacny historicky odber nesmime prevest na jine dite podle uctu
    connection.execute(
        text("""
        UPDATE timetable_calendar_subscriptions AS subscription
        SET revoked_at = coalesce(revoked_at, now()), student_id = NULL
        WHERE student_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM persons WHERE id = subscription.student_id
        )
        """)
    )
    person_references(connection, ["timetable_calendar_subscriptions"])
    # ochrana zustava aktivni i pri docasnem vypnuti modulu rozvrhu
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_revoke_reassigned_calendars()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE timetable_calendar_subscriptions
            SET revoked_at = now()
            WHERE owner_id = NEW.id AND revoked_at IS NULL;
            RETURN NEW;
        END;
        $$
        """)
    )
    connection.execute(
        text("""
        CREATE OR REPLACE TRIGGER bod_revoke_reassigned_calendars
        AFTER UPDATE OF person_id ON users
        FOR EACH ROW WHEN (OLD.person_id IS DISTINCT FROM NEW.person_id)
        EXECUTE FUNCTION bod_revoke_reassigned_calendars()
        """)
    )


UPGRADES = UPGRADES + (calendar_student_identity,)


def calendar_batch_ownership(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE teaching_plan_calendar_days "
            "ADD COLUMN IF NOT EXISTS calendar_batch_id uuid"
        )
    )


UPGRADES = UPGRADES + (calendar_batch_ownership,)


def calendar_extra_reversion(connection: Connection) -> None:
    # Existing installations also need the updated guard without recreating triggers.
    connection.execute(
        text(
            """
            CREATE OR REPLACE FUNCTION bod_guard_extra_lesson() RETURNS trigger
            LANGUAGE plpgsql AS $$
            DECLARE previous jsonb; current_row jsonb;
            BEGIN
                PERFORM pg_advisory_xact_lock_shared(7463812041);
                PERFORM pg_advisory_xact_lock(7463812042);
                IF TG_OP = 'INSERT' THEN
                    IF NEW.status <> 'proposed' OR NEW.decided_by IS NOT NULL OR
                       NEW.decided_at IS NOT NULL OR NEW.decision_note IS NOT NULL THEN
                        RAISE EXCEPTION 'Extra lesson must start as a proposal'
                            USING ERRCODE='23514';
                    END IF;
                    IF NOT EXISTS (
                        SELECT 1 FROM teaching_groups
                        WHERE id = NEW.group_id AND school_year_id = NEW.school_year_id
                    ) THEN
                        RAISE EXCEPTION 'Extra lesson group belongs to another year'
                            USING ERRCODE='23514';
                    END IF;
                    RETURN NEW;
                END IF;
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'Extra lesson history is immutable'
                        USING ERRCODE='23514';
                END IF;
                previous := to_jsonb(OLD);
                current_row := to_jsonb(NEW);
                IF NEW.decided_by IS NULL OR NEW.decided_at IS NULL THEN
                    RAISE EXCEPTION 'Extra lesson decision requires an actor and time'
                        USING ERRCODE='23514';
                END IF;
                IF (current_row - 'status' - 'decided_by' - 'decided_at'
                    - 'decision_note')
                   <> (previous - 'status' - 'decided_by' - 'decided_at'
                       - 'decision_note')
                   OR NOT (
                       (previous->>'status' = 'proposed' AND
                        current_row->>'status' IN
                            ('published', 'rejected', 'withdrawn'))
                       OR (previous->>'status' = 'published' AND
                           current_row->>'status' = 'cancelled')
                       OR (OLD.status = 'cancelled' AND NEW.status = 'published'
                           AND EXISTS (
                               SELECT 1 FROM timetable_calendar_impacts AS impact
                               WHERE impact.status = 'applied'
                                 AND impact.id::text = current_setting(
                                     'bod.reverting_calendar_impact', true
                                 )
                                 AND impact.changes @> jsonb_build_array(
                                     jsonb_build_object(
                                         'kind', 'extra_lesson', 'record_id', OLD.id
                                     )
                                 )
                           ))
                   ) THEN
                    RAISE EXCEPTION 'Invalid extra lesson transition'
                        USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
    )


UPGRADES = UPGRADES + (calendar_extra_reversion,)
