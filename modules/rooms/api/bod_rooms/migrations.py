"""Append-only room schema upgrades."""

from sqlalchemy import Connection

from .database_schema import initialize


def transfer_times(connection: Connection) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.tables["room_transfer_times"].create(connection, checkfirst=True)


def room_equipment(connection: Connection) -> None:
    from sqlmodel import SQLModel

    for name in ("room_equipment_types", "room_fixed_equipment"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


UPGRADES = (initialize, transfer_times, room_equipment)
