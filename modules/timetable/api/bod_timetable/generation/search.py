import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from threading import Event, Thread

from ortools.sat.python import cp_model


def solver_workers() -> int:
    available = (
        len(os.sched_getaffinity(0))
        if hasattr(os, "sched_getaffinity")
        else (os.cpu_count() or 1)
    )
    return max(1, min(4, available))


@contextmanager
def controlled_search(
    solver: cp_model.CpSolver, checkpoint: Callable[[], None]
) -> Iterator[None]:
    finished = Event()
    errors: list[Exception] = []

    def monitor() -> None:
        while not finished.wait(0.2):
            try:
                checkpoint()
            except Exception as error:
                errors.append(error)
                solver.stop_search()
                return

    watcher = Thread(target=monitor, name="timetable-control", daemon=True)
    watcher.start()
    try:
        yield
    finally:
        finished.set()
        watcher.join()
        if errors:
            raise errors[0]
