"""Ochrana dříve ověřených identit bez čtení obsahu archivu."""

from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.operations.service import digest


def evidence_revision(repo: DomainRepository, student_id: UUID) -> str | None:
    rows = repo.rows("registry_reporting_records", student_id=student_id)
    if not rows:
        return None
    replaced = {row["previous_id"] for row in rows}
    return digest(
        sorted(
            (row["id"], row["encrypted_attributes"])
            for row in rows
            if row["id"] not in replaced
        )
    )
