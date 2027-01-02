"""izolace databazi mezi procesy a schemat mezi jednotlivymi scenari."""

import os
import re
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from uuid import uuid4

from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import URL, make_url
from sqlalchemy.schema import CreateSchema, DropSchema


def worker_url(url: str, databases: str, worker: str) -> URL:
    target = make_url(url)
    if target.drivername == "postgresql":
        target = target.set(drivername="postgresql+psycopg")
    if not databases:
        return target

    # kazdy proces musi mit vlastni existujici databazi kvuli migracnim zamkum
    names = databases.split(",")
    match = re.fullmatch(r"gw([0-9]+)", worker)
    if (
        not match
        or int(match[1]) >= len(names)
        or len(set(names)) != len(names)
        or not all(re.fullmatch(r"[a-z_][a-z0-9_]{0,62}", name) for name in names)
    ):
        raise ValueError("Chybí jednoznačná testovací databáze pro proces pytest.")
    return target.set(database=names[int(match[1])])


@contextmanager
def postgres_database(url: str) -> Iterator[Engine]:
    target = worker_url(
        url, os.getenv("BOD_TEST_DATABASES", ""), os.getenv("PYTEST_XDIST_WORKER", "")
    )
    schema = "bod_test_" + uuid4().hex
    with ExitStack() as stack:
        control = create_engine(target, connect_args={"connect_timeout": 5})
        stack.callback(control.dispose)
        with control.begin() as connection:
            connection.execute(CreateSchema(schema))

        @stack.callback
        def drop_schema() -> None:
            with control.begin() as connection:
                connection.execute(DropSchema(schema, cascade=True))

        engine = create_engine(
            target,
            connect_args={
                "connect_timeout": 5,
                "options": f"-c search_path={schema} "
                "-c statement_timeout=30000 -c lock_timeout=15000",
            },
            execution_options={"schema_translate_map": {None: schema}},
        )
        stack.callback(engine.dispose)
        yield engine
