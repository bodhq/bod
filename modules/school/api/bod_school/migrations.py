"""Append-only owned upgrades after the original schema baseline."""

from collections.abc import Callable

from bod_core.database_schema import exclusion
from sqlalchemy import Connection, text
from sqlmodel import SQLModel

from .database_schema import initialize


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
    from bod_core.database_schema import exclusion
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
from .registry.migrations import registry_report_snapshots  # noqa: E402

# poradi revizi je spolecne pro celou skolu, dalsi kroky patri na konec souboru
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


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["school"]["tables"])


def school_person_identity(connection: Connection) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.tables["school_person_roles"].create(connection, checkfirst=True)
    connection.execute(
        text(
            "ALTER TABLE registry_students ADD COLUMN IF NOT EXISTS "
            "person_id uuid REFERENCES persons(id)"
        )
    )
    # history i mapping obsahuji pouze nize uvedene SQL konstanty
    history = """
        SELECT registry_student_id, student_id FROM class_enrollments
        WHERE registry_student_id IS NOT NULL
        UNION
        SELECT registry_student_id, student_id FROM teaching_group_memberships
        WHERE registry_student_id IS NOT NULL
    """
    ambiguous = connection.execute(
        text(
            "SELECT registry_student_id FROM (" + history + ") AS history "  # nosec B608
            "GROUP BY registry_student_id HAVING count(DISTINCT student_id) > 1 LIMIT 1"
        )
    ).scalar_one_or_none()
    if ambiguous is not None:
        raise RuntimeError("registry_person_history_conflict: " + str(ambiguous))
    mapping = (
        """
        SELECT registry.id AS registry_id,
               coalesce(registry.person_id, users.person_id, history.person_id,
                   md5('bod:registry-student:' || registry.id::text)::uuid)
                   AS person_id,
               registry.first_name, registry.last_name, registry.created_at
        FROM registry_students AS registry
        LEFT JOIN users ON users.id = registry.linked_user_id
        LEFT JOIN (
            SELECT registry_student_id, min(student_id::text)::uuid AS person_id
            FROM ("""  # nosec B608
        + history
        + """) AS records GROUP BY registry_student_id
        ) AS history ON history.registry_student_id = registry.id
    """
    )
    conflicting = connection.execute(
        text(
            "SELECT person_id FROM (" + mapping + ") AS identities "  # nosec B608
            "GROUP BY person_id HAVING count(*) > 1 LIMIT 1"
        )
    ).scalar_one_or_none()
    if conflicting is not None:
        raise RuntimeError("registry_person_identity_duplicate: " + str(conflicting))
    mismatch = connection.execute(
        text(
            "SELECT identities.registry_id FROM (" + mapping + ") AS identities "  # nosec B608
            "JOIN (" + history + ") AS history "
            "ON history.registry_student_id = identities.registry_id "
            "WHERE history.student_id <> identities.person_id LIMIT 1"
        )
    ).scalar_one_or_none()
    if mismatch is not None:
        raise RuntimeError("registry_person_history_conflict: " + str(mismatch))
    connection.execute(
        text(
            "INSERT INTO persons (id, record_code, first_name, last_name, "  # nosec B608
            "is_active, created_at, updated_at) SELECT person_id, "
            "'P-' || replace(person_id::text, '-', ''), first_name, last_name, "
            "true, created_at, created_at FROM (" + mapping + ") AS identities "
            "ON CONFLICT (id) DO NOTHING"
        )
    )
    connection.execute(
        text(
            "UPDATE persons AS person SET first_name = identities.first_name, "  # nosec B608
            "last_name = identities.last_name FROM (" + mapping + ") AS identities "
            "JOIN registry_students AS registry "
            "ON registry.id = identities.registry_id "
            "WHERE person.id = identities.person_id AND registry.person_id IS NULL"
        )
    )
    connection.execute(
        text(
            "UPDATE registry_students AS registry SET person_id = identities.person_id "  # nosec B608
            "FROM (" + mapping + ") AS identities "
            "WHERE registry.id = identities.registry_id AND registry.person_id IS NULL"
        )
    )
    connection.execute(
        text("ALTER TABLE registry_students ALTER COLUMN person_id SET NOT NULL")
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_registry_person ON "
            "registry_students(person_id)"
        )
    )
    connection.execute(
        text("""
        INSERT INTO school_person_roles (person_id, role)
        SELECT users.person_id, coalesce(scope.school_role_code, roles.role_code)
        FROM user_roles AS roles JOIN users ON users.id = roles.user_id
        LEFT JOIN role_school_scopes AS scope ON scope.role_code = roles.role_code
        WHERE coalesce(scope.school_role_code, roles.role_code) IN ('student',
            'parent' , 'teacher' )
        ON CONFLICT DO NOTHING
    """)
    )
    connection.execute(
        text(
            "INSERT INTO school_person_roles (person_id, role) SELECT "
            "person_id, 'student' FROM registry_students ON CONFLICT DO "
            "NOTHING"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_import_identities ADD COLUMN IF NOT EXISTS "
            "person_id uuid REFERENCES persons(id)"
        )
    )
    connection.execute(
        text(
            "UPDATE school_import_identities AS identity SET person_id = "
            "users.person_id FROM users WHERE users.id = identity.user_id "
            "AND identity.person_id IS NULL"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_import_identities ALTER COLUMN person_id "
            "SET NOT NULL, ALTER COLUMN user_id DROP NOT NULL"
        )
    )
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_membership_registry_identity() RETURNS trigger
        LANGUAGE plpgsql AS $$ DECLARE identity uuid; BEGIN
            SELECT id INTO identity FROM registry_students WHERE person_id =
                NEW.student_id;
            IF TG_OP = 'UPDATE' AND OLD.registry_student_id IS NOT NULL AND
               (NEW.registry_student_id IS DISTINCT FROM OLD.registry_student_id OR
                NEW.student_id IS DISTINCT FROM OLD.student_id) THEN
                RAISE EXCEPTION 'Membership identity is immutable' USING ERRCODE =
                    '23514' ;
            END IF;
            IF NEW.registry_student_id IS NOT NULL AND identity IS NOT NULL AND
               NEW.registry_student_id IS DISTINCT FROM identity THEN
                RAISE EXCEPTION 'Membership identity conflicts with person' USING
                    ERRCODE = '23514' ;
            END IF;
            NEW.registry_student_id := coalesce(NEW.registry_student_id, identity);
            RETURN NEW;
        END $$
    """)
    )
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_sync_membership_registry_identity() RETURNS
            trigger
        LANGUAGE plpgsql AS $$ BEGIN
            IF EXISTS (SELECT 1 FROM class_enrollments WHERE registry_student_id =
                NEW.id AND student_id <> NEW.person_id)
               OR EXISTS (SELECT 1 FROM teaching_group_memberships WHERE
                   registry_student_id = NEW.id AND student_id <> NEW.person_id) THEN
                RAISE EXCEPTION 'Registry person has another identity in history'
                    USING ERRCODE = '23514' ;
            END IF;
            UPDATE class_enrollments SET registry_student_id = NEW.id WHERE
                student_id = NEW.person_id AND registry_student_id IS NULL;
            UPDATE teaching_group_memberships SET registry_student_id = NEW.id WHERE
                student_id = NEW.person_id AND registry_student_id IS NULL;
            RETURN NEW;
        END $$
    """)
    )


def restore_registry_reports(connection: Connection) -> None:
    # puvodni aktualizace na revizi 28 mohla preskocit krok vlozeny na pozici 18
    if not connection.scalar(text("SELECT to_regclass('registry_reporting_records')")):
        registry_report_snapshots(connection)


UPGRADES = UPGRADES + (
    school_person_identity,
    stable_person_references,
    registry_report_snapshots,
    restore_registry_reports,
)


def ministry_receipts(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_ministry_receipts"].create(
        connection, checkfirst=True
    )

    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_registry_report_evidence "
            "ON registry_ministry_receipts"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_registry_report_evidence "
            "BEFORE UPDATE OR DELETE ON registry_ministry_receipts "
            "FOR EACH ROW EXECUTE FUNCTION bod_guard_registry_report_evidence()"
        )
    )


UPGRADES += (ministry_receipts,)


def registry_expert_assignments(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_expert_assignments"].create(
        connection, checkfirst=True
    )


UPGRADES += (registry_expert_assignments,)


def receipt_corrections(connection: Connection) -> None:
    connection.execute(
        text("""
        ALTER TABLE registry_ministry_receipts
        ADD COLUMN IF NOT EXISTS corrects_id uuid UNIQUE
            REFERENCES registry_ministry_receipts(id),
        ADD COLUMN IF NOT EXISTS correction_reason varchar(500)
    """)
    )


UPGRADES += (receipt_corrections,)


def identity_records(connection: Connection) -> None:
    for name in (
        "school_identity_fields",
        "school_identity_authorities",
        "school_identity_requests",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


UPGRADES += (identity_records,)


def registry_scope_and_result_revisions(connection: Connection) -> None:
    # Preserve old attestations. Never infer separate decisions or a snapshot
    # revision from historical evidence that only recorded a file digest.
    connection.execute(
        text("""
        ALTER TABLE registry_profile_confirmations
        ADD COLUMN IF NOT EXISTS supplementary_files jsonb
    """)
    )
    connection.execute(
        text("""
        ALTER TABLE registry_external_test_results
        ADD COLUMN IF NOT EXISTS collection_revision varchar(64),
        ADD COLUMN IF NOT EXISTS snapshot_revision varchar(64)
    """)
    )


UPGRADES += (registry_scope_and_result_revisions,)


def personnel(connection: Connection) -> None:
    for name in ("school_workplaces", "school_employments"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_guard_employment() RETURNS trigger
        LANGUAGE plpgsql AS $$ BEGIN
        RAISE EXCEPTION 'Employment changes require a correction'
        USING ERRCODE = '23514'; END $$
    """)
    )
    connection.execute(
        text("""
        CREATE OR REPLACE TRIGGER school_employment_history
        BEFORE UPDATE OR DELETE ON school_employments
        FOR EACH ROW EXECUTE FUNCTION bod_guard_employment()
    """)
    )


UPGRADES += (personnel,)


def concurrent_studies(connection: Connection) -> None:
    # A named field is a single point. An unspecified field overlaps every field.
    connection.execute(
        text("""DO $$ BEGIN
        IF to_regtype('bod_study_field_range') IS NULL THEN
            CREATE TYPE bod_study_field_range AS RANGE (subtype = uuid);
        END IF;
    END $$""")
    )
    connection.execute(
        text(
            "ALTER TABLE class_enrollments DROP CONSTRAINT "
            "IF EXISTS ex_student_enrollment"
        )
    )
    exclusion(
        connection,
        "class_enrollments",
        "ex_student_enrollment",
        "student_id WITH =, "
        "bod_study_field_range(study_field_id, study_field_id, '[]') WITH &&, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
    )
    exclusion(
        connection,
        "class_enrollments",
        "ex_student_class",
        "student_id WITH =, class_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
    )


UPGRADES += (concurrent_studies,)
