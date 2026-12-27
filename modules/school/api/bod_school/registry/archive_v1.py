"""Veřejná čtecí projekce starších snímků matriky pro důvěryhodné moduly."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import service
from sqlalchemy import select
from sqlmodel import Session

from .models import RegistryCollectionSnapshot


@dataclass(frozen=True)
class ArchiveEntry:
    id: UUID
    institution: str
    reference_date: date
    collection_code: str
    number: int
    available: bool


@dataclass(frozen=True)
class SealedFile:
    ciphertext: str
    checksum: str
    payload: str


@dataclass(frozen=True)
class ArchiveReader:
    _service: DomainService
    _actor: AccessContext

    def entries(self, offset: int, limit: int) -> list[ArchiveEntry]:
        require(offset >= 0 and 1 <= limit <= 101, "Neplatný rozsah archivu.")
        repo = self._service.repo
        doc = repo.table("registry_collection_snapshots")
        batch = repo.table("registry_collection_preparations")
        school = repo.table("registry_institutions")
        query = (
            select(
                doc.c.id,
                school.c.name,
                batch.c.reference_date,
                batch.c.collection_code,
                doc.c.number,
                doc.c.encrypted_export.is_not(None),
                doc.c.export_sha256.is_not(None),
            )
            .select_from(
                doc.join(batch, batch.c.id == doc.c.collection_id).join(
                    school, school.c.id == batch.c.institution_id
                )
            )
            .order_by(
                batch.c.reference_date.desc(), doc.c.created_at.desc(), doc.c.id.desc()
            )
            .offset(offset)
            .limit(limit)
        )
        rows = repo.db.execute(query)
        return [
            ArchiveEntry(key, name, reference, code, number, encrypted and checksum)
            for key, name, reference, code, number, encrypted, checksum in rows
        ]

    def sealed(self, key: UUID, permission: str) -> SealedFile:
        self._service.access.require(self._actor, permission)
        row = self._service.repo.one("registry_collection_snapshots", id=key)
        require(
            row["encrypted_export"]
            and row["export_sha256"]
            and not any(issue["severity"] == "error" for issue in row["issues"]),
            "Soubor není dostupný.",
            reason="archive_file_unavailable",
        )
        return SealedFile(
            row["encrypted_export"], row["export_sha256"], row["encrypted_payload"]
        )

    def downloaded(self, key: UUID, checksum: str) -> None:
        self._service.access.repo.audit(
            self._actor,
            "registry.archive_downloaded",
            "registry_collection_snapshots",
            str(key),
            after={"sha256": checksum},
        )


def read_archive[T](
    session: Session,
    actor: AccessContext,
    permissions: tuple[str, ...],
    read: Callable[[ArchiveReader], T],
) -> T:
    current = service(
        session,
        "registry_collection_snapshots",
        RegistryCollectionSnapshot,
        "registry.manage",
    )

    def checked(fresh: AccessContext) -> T:
        for permission in permissions:
            current.access.require(fresh, permission)
        return read(ArchiveReader(current, fresh))

    return current.transaction(actor, "registry.manage", checked)
