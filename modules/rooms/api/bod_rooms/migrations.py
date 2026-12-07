"""Append-only room schema upgrades."""

from .schema import initialize

UPGRADES = (initialize,)
