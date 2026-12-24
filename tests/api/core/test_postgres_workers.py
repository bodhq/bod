import pytest

from tests.api.support.postgres import worker_url

URL = "postgresql://localhost/test?connect_timeout=3"


def test_serial_url_and_parallel_databases():
    base = worker_url(URL, "", "")
    assert base.database == "test"
    assert base.drivername == "postgresql+psycopg"
    for index, name in enumerate(("first", "second")):
        target = worker_url(URL, "first,second", f"gw{index}")
        assert target == base.set(database=name)


@pytest.mark.parametrize(
    ("names", "worker"),
    [("one,one", "gw1"), ("one,two", "gw2"), ("one,", "gw0"), ("one,two", "")],
)
def test_invalid_worker_assignment_fails_before_connecting(names, worker):
    with pytest.raises(ValueError):
        worker_url(URL, names, worker)
