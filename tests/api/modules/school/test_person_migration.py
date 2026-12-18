from uuid import uuid4

import pytest


@pytest.mark.postgres
@pytest.mark.parametrize(
    "linked, historical", [(True, True), (False, True), (False, False)]
)
def test_person_migration_keeps_credentials_and_rebinds_enrollment(
    engine, linked, historical
):
    from bod_core.people.migrations import (
        person_identity,
        person_references,
        prepare_legacy_people,
    )
    from bod_school.migrations import school_person_identity
    from sqlalchemy import inspect, text
    from sqlalchemy.schema import CreateSchema, DropSchema

    schema = "person_migration_" + uuid4().hex
    account_id, registry_id, enrollment_id = uuid4(), uuid4(), uuid4()
    if not historical:
        registry_id = account_id
    with engine.connect().execution_options(schema_translate_map={}) as connection:
        connection.execute(CreateSchema(schema))
        connection.commit()
        try:
            with connection.begin():
                connection.execute(text('SET LOCAL search_path TO "' + schema + '"'))
                connection.execute(
                    text("""
                    CREATE TABLE users (
                        id uuid PRIMARY KEY, username varchar(64) UNIQUE NOT NULL,
                        hashed_password varchar NOT NULL, is_active boolean NOT NULL,
                        must_change_password boolean NOT NULL,
                        first_name varchar(100), last_name varchar(100),
                        display_name varchar(100), gender varchar(16),
                        email varchar(254), phone varchar(32),
                        created_at timestamptz NOT NULL DEFAULT now(),
                        updated_at timestamptz NOT NULL DEFAULT now()
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE identity_tokens (
                        id uuid PRIMARY KEY, user_id uuid REFERENCES users(id)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE user_roles (
                        user_id uuid REFERENCES users(id), role_code varchar(64)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE role_school_scopes (
                        role_code varchar(64), school_role_code varchar(64)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE registry_students (
                        id uuid PRIMARY KEY, linked_user_id uuid REFERENCES users(id),
                        first_name varchar(150), last_name varchar(150),
                        created_by uuid REFERENCES users(id),
                        created_at timestamptz DEFAULT now()
                    )
                """)
                )
                for name in ("class_enrollments", "teaching_group_memberships"):
                    connection.execute(
                        text(
                            f"CREATE TABLE {name} (id uuid PRIMARY KEY, "
                            "student_id uuid REFERENCES users(id), "
                            "registry_student_id uuid REFERENCES registry_students(id))"
                        )
                    )
                connection.execute(
                    text("""
                    CREATE TABLE school_import_identities (
                        source varchar, external_id varchar,
                        user_id uuid NOT NULL REFERENCES users(id),
                        PRIMARY KEY(source, external_id)
                    )
                """)
                )
                connection.execute(
                    text("""
                    INSERT INTO users (id, username, hashed_password, is_active,
                        must_change_password, first_name, last_name)
                    VALUES (:id, 'existing', 'existing-hash', false, false,
                        'Původní', 'Žák')
                """),
                    {"id": account_id},
                )
                connection.execute(
                    text("INSERT INTO user_roles VALUES (:id, 'student')"),
                    {"id": account_id},
                )
                connection.execute(
                    text("""
                    INSERT INTO registry_students
                        (id, linked_user_id, first_name, last_name, created_by)
                    VALUES (:id, :linked, 'Původní', 'Žák', :account)
                """),
                    {
                        "id": registry_id,
                        "account": account_id,
                        "linked": account_id if linked else None,
                    },
                )
                connection.execute(
                    text("INSERT INTO class_enrollments VALUES (:id, :account, :reg)"),
                    {
                        "id": enrollment_id,
                        "account": account_id,
                        "reg": registry_id if historical else None,
                    },
                )
                connection.execute(
                    text("""
                    INSERT INTO school_import_identities
                    VALUES ('legacy', 'student', :account)
                """),
                    {"account": account_id},
                )
                prepare_legacy_people(connection)
                person_identity(connection)
                school_person_identity(connection)
                person_references(
                    connection, ["class_enrollments", "teaching_group_memberships"]
                )
                person_identity(connection)
                school_person_identity(connection)
                account = (
                    connection.execute(
                        text("SELECT * FROM users WHERE id=:id"), {"id": account_id}
                    )
                    .mappings()
                    .one()
                )
                assert account["hashed_password"] == "existing-hash"
                assert account["is_active"] is False
                assert account["person_id"] == account_id
                assert (
                    connection.execute(
                        text("SELECT is_active FROM persons WHERE id=:id"),
                        {"id": account_id},
                    ).scalar_one()
                    is True
                )
                enrollment = (
                    connection.execute(text("SELECT * FROM class_enrollments"))
                    .mappings()
                    .one()
                )
                assert enrollment["id"] == enrollment_id
                assert enrollment["student_id"] == account_id
                assert enrollment["registry_student_id"] == (
                    registry_id if historical else None
                )
                matrix_person = connection.execute(
                    text("SELECT person_id FROM registry_students")
                ).scalar_one()
                assert (matrix_person == account_id) is historical
                assert any(
                    fk["constrained_columns"] == ["student_id"]
                    and fk["referred_table"] == "persons"
                    for fk in inspect(connection).get_foreign_keys(
                        "class_enrollments", schema=schema
                    )
                )
                assert (
                    connection.execute(
                        text("SELECT person_id FROM school_import_identities")
                    ).scalar_one()
                    == account_id
                )
                other_person, other_account = uuid4(), uuid4()
                connection.execute(
                    text("""
                    INSERT INTO persons (id, record_code, is_active,
                        created_at, updated_at)
                    VALUES (:id, 'other-person', true, now(), now())
                """),
                    {"id": other_person},
                )
                connection.execute(
                    text("""
                    INSERT INTO users (id, person_id, username, hashed_password,
                        is_active, must_change_password)
                    VALUES (:id, :person, 'new-account', 'new-hash', true, false)
                """),
                    {"id": other_account, "person": other_person},
                )
                prepare_legacy_people(connection)
                person_identity(connection)
                assert (
                    connection.execute(
                        text("SELECT id FROM persons WHERE id=:id"),
                        {"id": other_account},
                    ).first()
                    is None
                )
        finally:
            connection.rollback()
            connection.execute(DropSchema(schema, cascade=True))
            connection.commit()
