from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def registry_students(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_students"].create(connection, checkfirst=True)


def registry_student_account_link(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE registry_students ADD COLUMN IF NOT EXISTS "
            "linked_user_id uuid REFERENCES users(id) ON DELETE SET NULL"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_registry_students_linked_user_id "
            "ON registry_students (linked_user_id)"
        )
    )


def registry_profiles(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_organizations"].create(
        connection, checkfirst=True
    )
    SQLModel.metadata.tables["registry_institutions"].create(
        connection, checkfirst=True
    )


def registry_obligations(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_obligations"].create(connection, checkfirst=True)


def registry_study_events(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_study_events"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_registry_study_event() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Registry study events are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_registry_study_event "
            "ON registry_study_events"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_registry_study_event BEFORE UPDATE OR DELETE "
            "ON registry_study_events FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_registry_study_event()"
        )
    )


def registry_code_list_versions(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_code_list_versions"].create(
        connection, checkfirst=True
    )
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_registry_code_list_version() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Registry code list versions are immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_guard_registry_code_list_version "
            "ON registry_code_list_versions"
        )
    )
    connection.execute(
        text(
            "CREATE TRIGGER bod_guard_registry_code_list_version "
            "BEFORE UPDATE OR DELETE "
            "ON registry_code_list_versions FOR EACH ROW "
            "EXECUTE FUNCTION bod_guard_registry_code_list_version()"
        )
    )


def registry_collection_preparations(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_collection_preparations"].create(
        connection, checkfirst=True
    )


def registry_documents(connection: Connection) -> None:
    for name in ("registry_document_versions", "registry_document_approvals"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def registry_external_test_results(connection: Connection) -> None:
    SQLModel.metadata.tables["registry_external_test_results"].create(
        connection, checkfirst=True
    )


def registry_report_snapshots(connection: Connection) -> None:
    for name in (
        "profile_id",
        "school_part",
        "contact_name",
        "contact_email",
        "contact_phone",
    ):
        connection.execute(
            text(
                f"ALTER TABLE registry_collection_preparations "
                f"ADD COLUMN IF NOT EXISTS {name} varchar"
            )
        )
    tables = (
        "registry_reporting_records",
        "registry_official_code_lists",
        "registry_profile_confirmations",
        "registry_collection_snapshots",
    )
    for name in tables:
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    connection.execute(
        text(
            "CREATE OR REPLACE FUNCTION bod_guard_registry_report_evidence() "
            "RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
            "RAISE EXCEPTION 'Registry report evidence is immutable' "
            "USING ERRCODE = '23514'; END $$"
        )
    )
    for name in (*tables, "registry_external_test_results"):
        connection.execute(
            text(f"DROP TRIGGER IF EXISTS bod_guard_registry_report_evidence ON {name}")
        )
        connection.execute(
            text(
                f"CREATE TRIGGER bod_guard_registry_report_evidence "
                f"BEFORE UPDATE OR DELETE ON {name} FOR EACH ROW "
                "EXECUTE FUNCTION bod_guard_registry_report_evidence()"
            )
        )


UPGRADES = (
    registry_students,
    registry_student_account_link,
    registry_profiles,
    registry_obligations,
    registry_study_events,
    registry_code_list_versions,
    registry_collection_preparations,
    registry_documents,
    registry_external_test_results,
)
