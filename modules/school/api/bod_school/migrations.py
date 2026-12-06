"""Append-only owned upgrades after the original schema baseline."""

from .schema import initialize

UPGRADES = (initialize,)
