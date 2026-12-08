"""Append-only room schema upgrades."""

from sqlalchemy import Connection

from .schema import initialize


def transfer_times(connection: Connection) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.tables["room_transfer_times"].create(connection, checkfirst=True)


UPGRADES = (initialize, transfer_times)
