from pathlib import Path

from bod_core.database_schema import history
from sqlalchemy import Connection


def initialize(connection: Connection) -> None:
    history(
        connection,
        Path(__file__).with_name("history.sql"),
        "bod_guard_rooms_history",
        ["room_distance_models", "room_connections"],
    )
