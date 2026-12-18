"""Run the same invariants with PostgreSQL row and advisory locks in CI."""

import pytest

from tests.api.factories.accounts import (
    assert_concurrent_admin_deactivation,
    assert_concurrent_bootstrap,
)

pytestmark = pytest.mark.postgres


def test_concurrent_bootstrap(db_engine):
    assert_concurrent_bootstrap(db_engine)


def test_concurrent_admin_deactivation(admin):
    assert_concurrent_admin_deactivation(admin)


def test_normalized_username_lookup_can_use_index(db_engine):
    from sqlalchemy import text

    with db_engine.begin() as connection:
        # Check index eligibility even on the tiny, empty fixture table.
        connection.execute(text("SET LOCAL enable_seqscan = off"))
        plan = (
            connection.execute(
                text("EXPLAIN SELECT * FROM users WHERE username = 'normalized.user'")
            )
            .scalars()
            .all()
        )
        assert any("Index" in line for line in plan), plan
