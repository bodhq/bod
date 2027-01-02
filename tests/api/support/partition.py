"""Rozdělení stejného výběru pytest mezi nezávislé úlohy CI."""

import hashlib
import json
from pathlib import Path
from typing import Any

import pytest


def fingerprint(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def selection_id(cases: list[str]) -> str:
    return fingerprint(json.dumps(sorted(cases)))


class Selection:
    def __init__(self, path: Path, part: str):
        self.path = path
        self.part = part
        self.expected: set[str] = set()
        self.missing_worker = False
        self.started: list[str] = []
        self.finished: list[str] = []

    @pytest.hookimpl(optionalhook=True)
    def pytest_testnodedown(self, node: Any) -> None:
        # xdist sbira testy v jednotlivych procesech, ne v ridicim procesu
        if data := getattr(node, "workeroutput", {}).get("api_selection"):
            self.expected.add(data)
        else:
            self.missing_worker = True

    def pytest_runtest_logreport(self, report: pytest.TestReport) -> None:
        if report.when == "setup":
            self.started.append(fingerprint(report.nodeid))
        elif report.when == "teardown":
            self.finished.append(fingerprint(report.nodeid))

    def pytest_sessionfinish(self, session: pytest.Session, exitstatus: int) -> None:
        if exitstatus or session.config.option.collectonly:
            return
        if self.missing_worker or len(self.expected) != 1:
            raise pytest.UsageError("Procesy API nepotvrdily shodný výběr testů.")
        if sorted(self.started) != sorted(self.finished):
            raise pytest.UsageError("Některé případy API nemají potvrzený úklid.")
        self.path.write_text(
            json.dumps(
                {
                    "part": self.part,
                    "full": next(iter(self.expected)),
                    "cases": sorted(self.started),
                }
            ),
            encoding="utf-8",
        )


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption("--api-selection", type=Path)
    parser.addoption("--api-part", choices=("even", "odd"), required=True)


def pytest_configure(config: pytest.Config) -> None:
    if config.option.api_selection and not hasattr(config, "workerinput"):
        config.pluginmanager.register(
            Selection(config.option.api_selection, config.getoption("--api-part")),
            "api-selection",
        )


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(
    config: pytest.Config, items: list[pytest.Item]
) -> None:
    # po vyberu znacek stridame sousedni pripady vcetne parametru
    ordered = sorted(items, key=lambda item: item.nodeid)
    start = int(config.getoption("--api-part") == "odd")
    config.hook.pytest_deselected(items=ordered[1 - start :: 2])
    items[:] = ordered[start::2]

    if config.option.api_selection:
        names = [item.nodeid for item in ordered]
        if len(set(names)) != len(names):
            raise pytest.UsageError("Výběr API obsahuje duplicitní identifikátory.")
        proof = selection_id([fingerprint(name) for name in names])
        if hasattr(config, "workeroutput"):
            config.workeroutput["api_selection"] = proof
        else:
            selection = config.pluginmanager.get_plugin("api-selection")
            if not isinstance(selection, Selection):
                raise pytest.UsageError("Chybí kontrola výběru API.")
            selection.expected.add(proof)
