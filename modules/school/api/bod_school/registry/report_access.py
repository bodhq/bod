import os
from enum import StrEnum
from typing import Any

from bod_core.access.service import AccessContext
from bod_core.domain.service import DomainService


# rezim instalace nemeni prideleni prav jednotlivym rolim
class ReportAccess(StrEnum):
    LEGACY = "legacy"
    SPLIT = "split"


MODE = ReportAccess(os.environ.get("BOD_REGISTRY_REPORT_ACCESS", "legacy"))


class ReportPermission(StrEnum):
    READ = "registry.report.read"
    WRITE = "registry.report.write"
    APPROVE = "registry.report.approve"
    EXPORT = "registry.report.export"
    HISTORY = "registry.report.history"

    def for_actor(self, actor: AccessContext) -> str:
        # zvolene pravo transakce znovu overi po nacteni aktualni role
        if MODE == ReportAccess.LEGACY and "registry.manage" in actor.permissions:
            return "registry.manage"
        return self.value

    def allowed(self, actor: AccessContext) -> bool:
        return self.for_actor(actor) in actor.permissions


def profile_permission(actor: AccessContext, *, history: bool = False) -> str:
    choices = (ReportPermission.HISTORY,) if history else tuple(ReportPermission)
    for permission in choices:
        if permission.allowed(actor):
            return permission.for_actor(actor)
    return "registry.profile.approve"


def check_record_history(
    current: DomainService, actor: AccessContext, row: dict[str, Any]
) -> None:
    if current.repo.rows("registry_reporting_records", previous_id=row["id"]):
        current.access.require(actor, ReportPermission.HISTORY.for_actor(actor))
