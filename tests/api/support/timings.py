"""souhrn casu jednotlivych fazi testu vcetne paralelnich behu."""

import pytest


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    # ridici proces dostava hlaseni ze vsech pracovnich procesu
    totals = {"setup": 0.0, "call": 0.0, "teardown": 0.0}
    workers: dict[str, float] = {}
    for reports in terminalreporter.stats.values():
        for report in reports:
            if isinstance(report, pytest.TestReport):
                totals[report.when] += report.duration
                if worker := getattr(report, "worker_id", None):
                    workers[worker] = workers.get(worker, 0.0) + report.duration

    terminalreporter.write_line("Součet časů testů API napříč procesy")
    for phase, label in (
        ("setup", "Příprava"),
        ("call", "Provedení"),
        ("teardown", "Úklid"),
    ):
        terminalreporter.write_line(f"  {label} {totals[phase]:.2f} s")

    if workers:
        times = workers.values()
        terminalreporter.write_line(
            f"Workers {len(workers)} {min(times):.2f} {max(times):.2f}"
        )
