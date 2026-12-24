"""Kontrola účinného nastavení API uvnitř jednorázové zkušební školy."""

import sys

from bod_core.config import settings

# vzdy srovname hodnoty nactene primo aplikaci, bez vypisu konfigurace
DEFAULTS = {
    "login_max_failures": 5,
    "login_ip_max_failures": 100,
    "login_lock_minutes": 15,
    "session_idle_days": 7,
    "session_refresh_threshold_days": 2,
    "session_activity_interval_seconds": 300,
    "require_privileged_mfa": False,
    "cookie_secure": True,
    "debug": False,
}
CUSTOM = {
    **DEFAULTS,
    "login_max_failures": 4,
    "login_ip_max_failures": 80,
    "login_lock_minutes": 10,
    "session_idle_days": 5,
    "session_refresh_threshold_days": 1,
    "session_activity_interval_seconds": 160,
    "require_privileged_mfa": True,
}


def main() -> None:
    expected = {"default": DEFAULTS, "custom": CUSTOM}[sys.argv[1]]
    different = [
        key for key, value in expected.items() if getattr(settings, key) != value
    ]
    if different:
        raise SystemExit("Neshodné nastavení API: " + ", ".join(different))
    print("Ověřené volby API", len(expected))


if __name__ == "__main__":
    main()
