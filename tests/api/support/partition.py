"""Rozdělení stejného výběru pytest mezi nezávislé úlohy CI."""

import pytest


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption("--api-part", choices=("even", "odd"), required=True)


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(
    config: pytest.Config, items: list[pytest.Item]
) -> None:
    # Až po výběru značek. Sousední případy včetně parametrů střídají úlohy.
    ordered = sorted(items, key=lambda item: item.nodeid)
    start = int(config.getoption("--api-part") == "odd")
    config.hook.pytest_deselected(items=ordered[1 - start :: 2])
    items[:] = ordered[start::2]
