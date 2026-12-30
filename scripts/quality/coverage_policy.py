"""Požadavky na úplný běh před začleněním do main a při vydání."""

import os

MAIN_MINIMUM = 80


def main_required() -> bool:
    target = os.environ.get("BOD_COVERAGE_TARGET", "")
    return target in {"main", "refs/heads/main"} or target.startswith("refs/tags/v")
