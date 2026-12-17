from collections.abc import Callable

from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def grade_weights(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE student_grades ADD COLUMN IF NOT EXISTS "
            "weight numeric(12, 4) NOT NULL DEFAULT 1"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE student_grades ADD COLUMN IF NOT EXISTS "
            "scale_values jsonb NOT NULL DEFAULT '{}'::jsonb"
        )
    )


def grade_assignment_links(connection: Connection) -> None:
    SQLModel.metadata.tables["grade_assignment_links"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_grade_assignment_link() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM student_grades "
            "WHERE id = OLD.grade_id AND status = 'draft') THEN RETURN OLD; END IF; "
            "RAISE EXCEPTION 'Grade assignment links are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_grade_assignment_link "
            "ON grade_assignment_links"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_grade_assignment_link BEFORE UPDATE OR DELETE "
            "ON grade_assignment_links FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_grade_assignment_link()"
        )
    )


def grading_assessments(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_assessments"].create(connection, checkfirst=True)


def grading_policy_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_policy_drafts"].create(
        connection, checkfirst=True
    )


def grading_classification_review_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_classification_review_drafts"].create(
        connection, checkfirst=True
    )


def grade_assessment_link(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE student_grades ADD COLUMN IF NOT EXISTS "
            "assessment_id uuid REFERENCES grading_assessments(id)"
        )
    )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_student_grades_assessment_id "
            "ON student_grades (assessment_id)"
        )
    )


def grading_assessment_outcomes(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_assessment_outcomes"].create(
        connection, checkfirst=True
    )


def grading_retake_plans(connection: Connection) -> None:
    SQLModel.metadata.tables["grade_retake_plans"].create(connection, checkfirst=True)


def grading_adjustments(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_adjustments"].create(connection, checkfirst=True)


def grading_policy_constraint_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_policy_constraint_drafts"].create(
        connection, checkfirst=True
    )


def grading_classification_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["grading_classification_drafts"].create(
        connection, checkfirst=True
    )


def grading_active_assessment_unique(connection: Connection) -> None:
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS "
            "uq_student_grades_active_assessment_student "
            "ON student_grades (assessment_id, student_id) "
            "WHERE assessment_id IS NOT NULL AND status <> 'withdrawn'"
        )
    )


def grading_retake_decisions(connection: Connection) -> None:
    for column in (
        "status varchar NOT NULL DEFAULT 'draft'",
        "scheduled_on date",
        "decided_by uuid REFERENCES users(id)",
        "decided_at timestamptz",
    ):
        connection.execute(
            text("ALTER TABLE grade_retake_plans ADD COLUMN IF NOT EXISTS " + column)
        )
    connection.execute(
        text(
            "ALTER TABLE grade_retake_plans DROP CONSTRAINT IF EXISTS "
            "grade_retake_status"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE grade_retake_plans ADD CONSTRAINT grade_retake_status "
            "CHECK (status IN ('draft', 'applied', 'cancelled'))"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_grade_retake_applied_replacement "
            "ON grade_retake_plans (original_grade_id) "
            "WHERE status = 'applied' AND mode = 'replace'"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE grade_retake_plans DROP CONSTRAINT IF EXISTS "
            "grade_retake_plans_retake_grade_id_key"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_grade_retake_active_target "
            "ON grade_retake_plans (retake_grade_id) WHERE status <> 'cancelled'"
        )
    )


def grading_outcome_publication(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE grading_assessment_outcomes ADD COLUMN IF NOT EXISTS "
            "published_at timestamptz"
        )
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    grade_weights,
    grade_assignment_links,
    grading_assessments,
    grading_policy_drafts,
    grading_classification_review_drafts,
    grade_assessment_link,
    grading_assessment_outcomes,
    grading_retake_plans,
    grading_adjustments,
    grading_policy_constraint_drafts,
    grading_classification_drafts,
    grading_active_assessment_unique,
    grading_outcome_publication,
    grading_retake_decisions,
)


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["grading"]["tables"])


UPGRADES = UPGRADES + (stable_person_references,)


def approved_policies_and_classification(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE student_grades ADD COLUMN IF NOT EXISTS "
            "policy_context jsonb NOT NULL DEFAULT '[]'::jsonb"
        )
    )
    for name in (
        "approved_grading_policies",
        "grading_policy_exceptions",
        "grading_classification_closures",
        "grading_classification_decisions",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_grading_evidence() RETURNS trigger "
            "LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION "
            "'Approved grading evidence is immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    for name in (
        "approved_grading_policies",
        "grading_classification_closures",
        "grading_classification_decisions",
    ):
        connection.execute(
            text(f"DROP TRIGGER IF EXISTS bod_guard_grading_evidence ON {name}")
        )
        connection.execute(
            text(
                "CREATE TRIGGER bod_guard_grading_evidence BEFORE UPDATE OR DELETE "
                f"ON {name} "
                "FOR EACH ROW EXECUTE FUNCTION bod_guard_grading_evidence()"
            )
        )


UPGRADES = UPGRADES + (approved_policies_and_classification,)
