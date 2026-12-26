"""One projection for new events and explicitly approved historical cleanup."""

from typing import Any

ACCOUNT_FIELDS = frozenset({"roles", "is_active", "must_change_password"})
FIELDS = {
    "user.created": ACCOUNT_FIELDS,
    "user.updated": ACCOUNT_FIELDS,
    "user.deleted": ACCOUNT_FIELDS,
    "admin.bootstrapped": ACCOUNT_FIELDS,
    "user.emergency_blocked": ACCOUNT_FIELDS,
    "profile.updated": frozenset(),
    "classbook.corrected": frozenset(),
    "classbook.actual_lesson_linked": frozenset({"lesson_occurrence_id"}),
    "classbook.extra_lesson_linked": frozenset({"extra_lesson_id"}),
    "notifications.push_device_registered": frozenset({"revoked"}),
}


def project(code: str, data: dict[str, Any] | None) -> dict[str, Any] | None:
    if code not in FIELDS or data is None:
        return data
    return {key: value for key, value in data.items() if key in FIELDS[code]} or None
