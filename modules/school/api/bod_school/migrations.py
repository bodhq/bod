"""Append-only owned upgrades after the original schema baseline."""

from collections.abc import Callable

from bod_core.schema import exclusion
from sqlalchemy import Connection, text
from sqlmodel import SQLModel

from .schema import initialize


def school_workflows(connection: Connection) -> None:
    SQLModel.metadata.tables["school_import_identities"].create(
        connection, checkfirst=True
    )


def teacher_qualifications(connection: Connection) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.tables["teacher_subject_qualifications"].create(
        connection, checkfirst=True
    )


def parent_access(connection: Connection) -> None:
    from datetime import date
    from uuid import NAMESPACE_URL, uuid5

    from sqlalchemy import select

    for name in ("student_access_contexts", "parent_access_grants"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    grants = SQLModel.metadata.tables["parent_access_grants"]
    links = SQLModel.metadata.tables["parent_students"]
    for link in connection.execute(select(links)).mappings():
        identity = uuid5(
            NAMESPACE_URL, f"bod:legacy-parent:{link['parent_id']}:{link['student_id']}"
        )
        if connection.execute(
            select(grants.c.id).where(grants.c.id == identity)
        ).first():
            continue
        connection.execute(
            grants.insert().values(
                id=identity,
                parent_id=link["parent_id"],
                student_id=link["student_id"],
                relationship="unspecified",
                access_from=date.min,
                can_read=True,
                can_request_excuse=True,
                adult_consent=False,
                legacy=True,
                source="legacy_parent_students",
            )
        )


def qualification_intervals(connection: Connection) -> None:
    from bod_core.schema import exclusion
    from sqlalchemy import inspect, text

    primary = inspect(connection).get_pk_constraint("teacher_subject_qualifications")
    if set(primary["constrained_columns"]) != {
        "teacher_id",
        "subject_id",
        "valid_from",
    }:
        if not primary["name"]:
            raise RuntimeError("Primární klíč odbornosti nemá jméno.")
        name = connection.dialect.identifier_preparer.quote(primary["name"])
        connection.execute(
            text(f"ALTER TABLE teacher_subject_qualifications DROP CONSTRAINT {name}")
        )
        connection.execute(
            text(
                "ALTER TABLE teacher_subject_qualifications ADD PRIMARY KEY "
                "(teacher_id, subject_id, valid_from)"
            )
        )
    exclusion(
        connection,
        "teacher_subject_qualifications",
        "ex_teacher_qualification",
        "teacher_id WITH =, subject_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
    )


def retired_group_memberships(connection: Connection) -> None:
    SQLModel.metadata.tables["retired_group_memberships"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_retired_group_membership() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Retired group memberships are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_retired_group_membership "
            "ON retired_group_memberships"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_retired_group_membership "
            "BEFORE UPDATE OR DELETE ON retired_group_memberships FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_retired_group_membership()"
        )
    )


def retired_class_enrollments(connection: Connection) -> None:
    SQLModel.metadata.tables["retired_class_enrollments"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_retired_class_enrollment() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Retired class enrollments are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_retired_class_enrollment "
            "ON retired_class_enrollments"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_retired_class_enrollment "
            "BEFORE UPDATE OR DELETE ON retired_class_enrollments FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_retired_class_enrollment()"
        )
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    initialize,
    school_workflows,
    teacher_qualifications,
    parent_access,
    qualification_intervals,
    retired_group_memberships,
    retired_class_enrollments,
)


from .incidents.migrations import UPGRADES as _INCIDENTS_UPGRADES  # noqa: E402
from .registry.migrations import UPGRADES as _REGISTRY_UPGRADES  # noqa: E402

UPGRADES = UPGRADES + _REGISTRY_UPGRADES + _INCIDENTS_UPGRADES


def enrollment_student_index(connection: Connection) -> None:
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_class_enrollments_student_valid_from "
            "ON class_enrollments (student_id, valid_from)"
        )
    )


UPGRADES = UPGRADES + (enrollment_student_index,)


def membership_registry_identity(connection: Connection) -> None:
    for table in ("class_enrollments", "teaching_group_memberships"):
        connection.execute(
            text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS "
                "registry_student_id uuid REFERENCES registry_students(id) "
                "ON DELETE SET NULL"
            )
        )
        connection.execute(
            text(
                # nazev tabulky pochazi pouze z pevneho seznamu migrace
                f"UPDATE {table} AS membership SET registry_student_id = registry.id "  # nosec B608
                "FROM registry_students AS registry "
                "WHERE registry.linked_user_id = membership.student_id "
                "AND membership.registry_student_id IS DISTINCT FROM registry.id"
            )
        )
        connection.execute(
            text(
                # nazev tabulky pochazi pouze z pevneho seznamu migrace
                f"UPDATE {table} AS membership SET registry_student_id = NULL "  # nosec B608
                "WHERE membership.registry_student_id IS NOT NULL AND NOT EXISTS "
                "(SELECT 1 FROM registry_students AS registry "
                "WHERE registry.id = membership.registry_student_id "
                "AND registry.linked_user_id = membership.student_id)"
            )
        )
        connection.execute(
            text(
                f"CREATE INDEX IF NOT EXISTS ix_{table}_registry_student_id "
                f"ON {table} (registry_student_id)"
            )
        )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_membership_registry_identity() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "SELECT id INTO NEW.registry_student_id FROM registry_students "
            "WHERE linked_user_id = NEW.student_id; RETURN NEW; END $$"
        )
    )
    for table in ("class_enrollments", "teaching_group_memberships"):
        connection.execute(
            text(f"DROP TRIGGER IF EXISTS bod_membership_registry_identity ON {table}")
        )
        connection.execute(
            text(
                f"CREATE TRIGGER bod_membership_registry_identity BEFORE INSERT OR "
                f"UPDATE OF student_id, registry_student_id ON {table} "
                "FOR EACH ROW EXECUTE FUNCTION bod_membership_registry_identity()"
            )
        )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_sync_membership_registry_identity() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF TG_OP = 'UPDATE' AND OLD.linked_user_id IS NOT NULL "
            "AND OLD.linked_user_id IS DISTINCT FROM NEW.linked_user_id THEN "
            "UPDATE class_enrollments SET registry_student_id = NULL "
            "WHERE student_id = OLD.linked_user_id; "
            "UPDATE teaching_group_memberships SET registry_student_id = NULL "
            "WHERE student_id = OLD.linked_user_id; END IF; "
            "IF NEW.linked_user_id IS NOT NULL THEN "
            "UPDATE class_enrollments SET registry_student_id = NEW.id "
            "WHERE student_id = NEW.linked_user_id; "
            "UPDATE teaching_group_memberships SET registry_student_id = NEW.id "
            "WHERE student_id = NEW.linked_user_id; END IF; RETURN NEW; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_sync_membership_registry_identity "
            "ON registry_students"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_sync_membership_registry_identity AFTER INSERT OR "
            "UPDATE OF linked_user_id ON registry_students FOR EACH ROW "
            "EXECUTE FUNCTION bod_sync_membership_registry_identity()"
        )
    )


UPGRADES = UPGRADES + (membership_registry_identity,)


def preserve_membership_registry_identity(connection: Connection) -> None:
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_membership_registry_identity() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ "
            "DECLARE current_identity uuid; BEGIN "
            "SELECT id INTO current_identity FROM registry_students "
            "WHERE linked_user_id = NEW.student_id; "
            "IF TG_OP = 'UPDATE' AND OLD.registry_student_id IS NOT NULL THEN "
            "IF NEW.student_id IS DISTINCT FROM OLD.student_id AND "
            "current_identity IS DISTINCT FROM OLD.registry_student_id THEN "
            "RAISE EXCEPTION 'Membership identity cannot be reassigned' "
            "USING ERRCODE = '23514'; END IF; "
            "IF current_identity IS NOT NULL AND "
            "current_identity IS DISTINCT FROM OLD.registry_student_id THEN "
            "RAISE EXCEPTION 'Account conflicts with membership identity' "
            "USING ERRCODE = '23514'; END IF; "
            "NEW.registry_student_id := OLD.registry_student_id; "
            "ELSE NEW.registry_student_id := current_identity; END IF; "
            "RETURN NEW; END $$"
        )
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_sync_membership_registry_identity() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "IF NEW.linked_user_id IS NOT NULL THEN "
            "IF EXISTS (SELECT 1 FROM class_enrollments WHERE "
            "registry_student_id = NEW.id AND student_id <> NEW.linked_user_id) "
            "OR EXISTS (SELECT 1 FROM teaching_group_memberships WHERE "
            "registry_student_id = NEW.id AND student_id <> NEW.linked_user_id) "
            "THEN RAISE EXCEPTION 'Registry identity has another account in history' "
            "USING ERRCODE = '23514'; END IF; "
            "UPDATE class_enrollments SET registry_student_id = NEW.id "
            "WHERE student_id = NEW.linked_user_id; "
            "UPDATE teaching_group_memberships SET registry_student_id = NEW.id "
            "WHERE student_id = NEW.linked_user_id; END IF; RETURN NEW; END $$"
        )
    )


UPGRADES = UPGRADES + (preserve_membership_registry_identity,)


def reject_membership_identity_rewrites(connection: Connection) -> None:
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_membership_registry_identity() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ "
            "DECLARE current_identity uuid; BEGIN "
            "SELECT id INTO current_identity FROM registry_students "
            "WHERE linked_user_id = NEW.student_id; "
            "IF TG_OP = 'UPDATE' AND OLD.registry_student_id IS NOT NULL THEN "
            "IF NEW.registry_student_id IS DISTINCT FROM OLD.registry_student_id THEN "
            "RAISE EXCEPTION 'Membership identity is immutable' "
            "USING ERRCODE = '23514'; END IF; "
            "IF NEW.student_id IS DISTINCT FROM OLD.student_id AND "
            "current_identity IS DISTINCT FROM OLD.registry_student_id THEN "
            "RAISE EXCEPTION 'Membership identity cannot be reassigned' "
            "USING ERRCODE = '23514'; END IF; "
            "IF current_identity IS NOT NULL AND "
            "current_identity IS DISTINCT FROM OLD.registry_student_id THEN "
            "RAISE EXCEPTION 'Account conflicts with membership identity' "
            "USING ERRCODE = '23514'; END IF; "
            "NEW.registry_student_id := OLD.registry_student_id; "
            "ELSE IF NEW.registry_student_id IS NOT NULL AND "
            "NEW.registry_student_id IS DISTINCT FROM current_identity THEN "
            "RAISE EXCEPTION 'Invalid membership identity' "
            "USING ERRCODE = '23514'; END IF; "
            "NEW.registry_student_id := current_identity; END IF; "
            "RETURN NEW; END $$"
        )
    )


UPGRADES = UPGRADES + (reject_membership_identity_rewrites,)


def restrict_referenced_registry_identity_deletion(connection: Connection) -> None:
    for table in ("class_enrollments", "teaching_group_memberships"):
        connection.execute(
            text(
                # tabulky jsou pevne a nazvy constraintu cituje format s %I
                "DO $$ DECLARE item record; BEGIN FOR item IN "  # nosec B608
                "SELECT c.conname FROM pg_constraint c JOIN pg_attribute a "
                "ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) "
                f"WHERE c.conrelid = '{table}'::regclass "
                "AND c.confrelid = 'registry_students'::regclass "
                "AND c.contype = 'f' AND a.attname = 'registry_student_id' "
                "LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', "
                f"'{table}'::regclass, item.conname); END LOOP; END $$"
            )
        )
        connection.execute(
            text(
                f"ALTER TABLE {table} ADD CONSTRAINT fk_{table}_registry_student "
                "FOREIGN KEY (registry_student_id) REFERENCES registry_students(id) "
                "ON DELETE RESTRICT"
            )
        )


UPGRADES = UPGRADES + (restrict_referenced_registry_identity_deletion,)


def registry_membership_exclusion(connection: Connection) -> None:
    exclusion(
        connection,
        "class_enrollments",
        "ex_registry_student_enrollment",
        "registry_student_id WITH =, daterange(valid_from, valid_to, '[)') WITH &&",
        " WHERE (registry_student_id IS NOT NULL)",
    )
    exclusion(
        connection,
        "teaching_group_memberships",
        "ex_registry_group_membership",
        "group_id WITH =, registry_student_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
        " WHERE (registry_student_id IS NOT NULL)",
    )


UPGRADES = UPGRADES + (registry_membership_exclusion,)
