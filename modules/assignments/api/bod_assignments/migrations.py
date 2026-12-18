from collections.abc import Callable

from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def submission_workflow(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS "
            "workflow_status varchar NOT NULL DEFAULT 'submitted'"
        )
    )
    connection.execute(
        text(
            "UPDATE assignment_submissions SET workflow_status = 'reviewed' "
            "WHERE feedback_at IS NOT NULL AND workflow_status = 'submitted'"
        )
    )


def assignment_versions(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE school_assignments ADD COLUMN IF NOT EXISTS "
            "current_version_number integer NOT NULL DEFAULT 0"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS "
            "assignment_version_number integer NOT NULL DEFAULT 1"
        )
    )
    SQLModel.metadata.tables["assignment_versions"].create(connection, checkfirst=True)
    connection.execute(
        text(
            "INSERT INTO assignment_versions "
            "(id, assignment_id, number, title, instructions, due_at, allow_late, "
            "allow_resubmission, created_by, created_at) "
            "SELECT gen_random_uuid(), id, 1, title, instructions, due_at, allow_late, "
            "allow_resubmission, created_by, COALESCE(published_at, created_at) "
            "FROM school_assignments WHERE status <> 'draft' "
            "ON CONFLICT (assignment_id, number) DO NOTHING"
        )
    )
    connection.execute(
        text(
            "UPDATE school_assignments SET current_version_number = 1 "
            "WHERE status <> 'draft' AND current_version_number = 0"
        )
    )
    connection.execute(
        text(
            "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint "
            "WHERE conname = 'fk_assignment_submission_version' "
            "AND conrelid = 'assignment_submissions'::regclass) THEN "
            "ALTER TABLE assignment_submissions ADD CONSTRAINT "
            "fk_assignment_submission_version FOREIGN KEY "
            "(assignment_id, assignment_version_number) REFERENCES "
            "assignment_versions (assignment_id, number); END IF; END $$"
        )
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_assignment_submission_version() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF TG_OP = 'INSERT' OR NEW.attempt <> OLD.attempt THEN "
            "SELECT current_version_number INTO NEW.assignment_version_number "
            "FROM school_assignments WHERE id = NEW.assignment_id; "
            "IF NEW.assignment_version_number IS NULL "
            "OR NEW.assignment_version_number < 1 THEN "
            "RAISE EXCEPTION 'Assignment version is not published' "
            "USING ERRCODE = '23514'; "
            "END IF; END IF; RETURN NEW; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_assignment_submission_version "
            "ON assignment_submissions"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_assignment_submission_version "
            "BEFORE INSERT OR UPDATE OF attempt "
            "ON assignment_submissions FOR EACH ROW "
            "EXECUTE FUNCTION bod_assignment_submission_version()"
        )
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_assignment_version() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Assignment versions are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_assignment_version ON assignment_versions"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_assignment_version BEFORE UPDATE OR DELETE "
            "ON assignment_versions FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_assignment_version()"
        )
    )


def assignment_attempts(connection: Connection) -> None:
    SQLModel.metadata.tables["assignment_attempts"].create(connection, checkfirst=True)
    connection.execute(
        text(
            "INSERT INTO assignment_attempts "
            "(id, submission_id, assignment_id, number, assignment_version_number, "
            "text, submitted_at, late) "
            "SELECT gen_random_uuid(), s.id, s.assignment_id, "
            "(r.data->>'attempt')::integer, "
            "COALESCE((r.data->>'assignment_version_number')::integer, 1), "
            "r.data->>'text', (r.data->>'submitted_at')::timestamptz, "
            "COALESCE((r.data->>'late')::boolean, false) "
            "FROM (SELECT DISTINCT ON (submission_id, (data->>'attempt')::integer) "
            "submission_id, data FROM submission_revisions "
            "WHERE data ? 'attempt' AND data ? 'submitted_at' AND data ? 'text' "
            "ORDER BY submission_id, (data->>'attempt')::integer, created_at, id) r "
            "JOIN assignment_submissions s ON s.id = r.submission_id "
            "ON CONFLICT (submission_id, number) DO NOTHING"
        )
    )
    connection.execute(
        text(
            "INSERT INTO assignment_attempts "
            "(id, submission_id, assignment_id, number, assignment_version_number, "
            "text, submitted_at, late) "
            "SELECT gen_random_uuid(), id, assignment_id, attempt, "
            "assignment_version_number, text, submitted_at, late "
            "FROM assignment_submissions "
            "ON CONFLICT (submission_id, number) DO NOTHING"
        )
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_assignment_attempt() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Assignment attempts are immutable' "
            "USING ERRCODE = '23514'; "
            "END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_assignment_attempt ON assignment_attempts"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_assignment_attempt BEFORE UPDATE OR DELETE "
            "ON assignment_attempts FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_assignment_attempt()"
        )
    )


def assignment_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["assignment_drafts"].create(connection, checkfirst=True)


def assignment_lesson_links(connection: Connection) -> None:
    SQLModel.metadata.tables["assignment_lesson_links"].create(
        connection, checkfirst=True
    )
    SQLModel.metadata.tables["assignment_channel_links"].create(
        connection, checkfirst=True
    )


def assignment_work_groups(connection: Connection) -> None:
    SQLModel.metadata.tables["assignment_work_groups"].create(
        connection, checkfirst=True
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    submission_workflow,
    assignment_versions,
    assignment_attempts,
    assignment_drafts,
    assignment_lesson_links,
    assignment_work_groups,
)


from .activities.migrations import UPGRADES as _ACTIVITIES_UPGRADES  # noqa: E402

UPGRADES = UPGRADES + _ACTIVITIES_UPGRADES


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["assignments"]["tables"])


UPGRADES = UPGRADES + (stable_person_references,)
