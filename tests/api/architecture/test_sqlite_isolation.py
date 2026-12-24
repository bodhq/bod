"""Committed schema and data must not leak into the next database."""

import sqlite3
from contextlib import closing

from tests.api.support.sqlite import configure_connection


def test_new_copy_is_pristine_after_a_committed_write(sqlite_copy):
    first = sqlite_copy("first.sqlite3")
    with closing(sqlite3.connect(first)) as writer:
        writer.execute("CREATE TABLE isolation_probe (value INTEGER)")
        writer.execute("INSERT INTO isolation_probe VALUES (42)")
        writer.commit()
        with closing(sqlite3.connect(first)) as reader:
            assert reader.execute("SELECT value FROM isolation_probe").fetchone() == (
                42,
            )

    second = sqlite_copy("second.sqlite3")
    with closing(sqlite3.connect(second)) as reader:
        configure_connection(reader)
        assert (
            reader.execute(
                "SELECT name FROM sqlite_master WHERE name='isolation_probe'"
            ).fetchone()
            is None
        )
        assert reader.execute("PRAGMA integrity_check").fetchone() == ("ok",)
