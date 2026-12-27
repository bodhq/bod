from threading import Event

import pytest
from bod_timetable.generation import service


@pytest.fixture
def manual_generation_worker(monkeypatch):
    """Test přebírá úlohu sám. Klient nesmí ve stejnou chvíli spustit druhý odběr."""
    monkeypatch.setattr(service, "start_worker", lambda engine: None)
    monkeypatch.setattr(service, "stop_worker", lambda engine: None)
    monkeypatch.setattr(service, "_worker_stop", Event())
