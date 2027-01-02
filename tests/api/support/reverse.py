"""Obrácené pořadí vybraných případů pro kontrolu nezávislosti na pořadí."""

import pytest


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    items.reverse()
