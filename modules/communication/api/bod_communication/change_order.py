from sqlalchemy import Connection, text

CHANGE_SEQUENCE_LOCK = 7463812051


def lock_change_sequence(connection: Connection) -> None:
    if connection.dialect.name == "postgresql":
        # zamek plati do commitu, dalsi zapis nedostane vyssi sekvenci pred potvrzenim
        connection.execute(
            text("SELECT pg_advisory_xact_lock(:key)"), {"key": CHANGE_SEQUENCE_LOCK}
        )
