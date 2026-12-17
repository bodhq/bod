from sqlalchemy import Connection, inspect, text
from sqlmodel import SQLModel


def person_identity(connection: Connection) -> None:
    SQLModel.metadata.tables["persons"].create(connection, checkfirst=True)
    connection.execute(
        text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS "
            "activation_pending boolean NOT NULL DEFAULT false"
        )
    )
    for name, definition in {
        "issued_by": "uuid REFERENCES users(id)",
        "delivery_method": "varchar(16) NOT NULL DEFAULT 'email'",
        "revoked_at": "timestamptz",
    }.items():
        connection.execute(
            text(
                f"ALTER TABLE identity_tokens ADD COLUMN IF NOT EXISTS "
                f"{name} {definition}"
            )
        )
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS person_id uuid")
    )
    connection.execute(
        text(
            "ALTER TABLE users ALTER COLUMN first_name TYPE varchar(150), "
            "ALTER COLUMN last_name TYPE varchar(150), ALTER COLUMN "
            "display_name TYPE varchar(150)"
        )
    )
    connection.execute(
        text("""
        INSERT INTO persons (id, record_code, first_name, last_name, display_name,
                             gender, email, phone, is_active, created_at, updated_at)
        SELECT coalesce(person_id, id),
               'P-' || replace(coalesce(person_id, id)::text, '-', ''),
               first_name, last_name,
               display_name, gender, email, phone, true, created_at, updated_at
        FROM users ON CONFLICT (id) DO NOTHING
    """)
    )
    connection.execute(text("UPDATE users SET person_id = id WHERE person_id IS NULL"))
    connection.execute(text("ALTER TABLE users ALTER COLUMN person_id SET NOT NULL"))
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_person_id ON users (person_id)"
        )
    )
    if not any(
        fk["constrained_columns"] == ["person_id"]
        for fk in inspect(connection).get_foreign_keys("users")
    ):
        connection.execute(
            text(
                "ALTER TABLE users ADD CONSTRAINT fk_users_person FOREIGN KEY "
                "(person_id) REFERENCES persons(id) ON DELETE RESTRICT"
            )
        )
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_ensure_user_person() RETURNS trigger
        LANGUAGE plpgsql AS $$ BEGIN
            NEW.person_id := coalesce(NEW.person_id, NEW.id);
            INSERT INTO persons (id, record_code, first_name, last_name, display_name,
                                 gender, email, phone, is_active, created_at,
                                     updated_at)
            VALUES (NEW.person_id, 'P-' || replace(NEW.person_id::text, '-', ''),
                    NEW.first_name, NEW.last_name, NEW.display_name, NEW.gender,
                    NEW.email, NEW.phone, true, coalesce(NEW.created_at, now()),
                    coalesce(NEW.updated_at, now())) ON CONFLICT (id) DO NOTHING;
            RETURN NEW;
        END $$
    """)
    )
    connection.execute(text("DROP TRIGGER IF EXISTS bod_ensure_user_person ON users"))
    connection.execute(
        text(
            "CREATE TRIGGER bod_ensure_user_person BEFORE INSERT ON users "
            "FOR EACH ROW EXECUTE FUNCTION bod_ensure_user_person()"
        )
    )


def person_references(connection: Connection, names: list[str]) -> None:
    inspector = inspect(connection)
    quote = connection.dialect.identifier_preparer.quote
    for name in names:
        table = SQLModel.metadata.tables[name]
        fields = {
            fk.parent.name: fk
            for fk in table.foreign_keys
            if fk.column.table.name == "persons"
        }
        if not fields or not inspector.has_table(name):
            continue
        for existing in inspector.get_foreign_keys(name):
            columns = existing["constrained_columns"]
            if len(columns) != 1 or columns[0] not in fields:
                continue
            field = columns[0]
            if existing["referred_table"] == "persons":
                fields.pop(field)
            elif existing["referred_table"] == "users" and existing["name"]:
                connection.execute(
                    text(
                        f"ALTER TABLE {quote(name)} "
                        f"DROP CONSTRAINT {quote(existing['name'])}"
                    )
                )
        for field, foreign_key in fields.items():
            constraint = quote("fk_" + name + "_" + field + "_person")
            rule = " ON DELETE " + foreign_key.ondelete if foreign_key.ondelete else ""
            connection.execute(
                text(
                    f"ALTER TABLE {quote(name)} ADD CONSTRAINT {constraint} "
                    f"FOREIGN KEY ({quote(field)}) REFERENCES persons(id){rule}"
                )
            )


def prepare_legacy_people(connection: Connection) -> None:
    columns = {column["name"] for column in inspect(connection).get_columns("users")}
    SQLModel.metadata.tables["persons"].create(connection, checkfirst=True)
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS person_id uuid")
    )
    # nazvy a hodnotove vyrazy vybirame jen z pevnych konstant teto migrace
    fields = ["first_name", "last_name", "display_name", "gender", "email", "phone"]
    values = [field if field in columns else "NULL" for field in fields]
    created = "coalesce(created_at, now())" if "created_at" in columns else "now()"
    updated = "coalesce(updated_at, now())" if "updated_at" in columns else created
    connection.execute(
        text(
            "INSERT INTO persons (id, record_code, "  # nosec B608
            + ", ".join(fields)
            + ", is_active, created_at, updated_at) SELECT coalesce(person_id, id), "  # nosec B608
            + "'P-' || replace(coalesce(person_id, id)::text, '-', ''), "
            + ", ".join(values)
            + ", true, "
            + created
            + ", "
            + updated
            + " FROM users ON CONFLICT (id) DO NOTHING"
        )
    )
    connection.execute(text("UPDATE users SET person_id = id WHERE person_id IS NULL"))
