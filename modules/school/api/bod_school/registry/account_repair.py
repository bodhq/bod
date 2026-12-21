from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, require
from bod_core.modules import table_available
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, reject
from bod_core.people.accounts import require_new_activation
from bod_core.users.models import utcnow
from pydantic import Field, StrictBool
from sqlalchemy import Select, func, select, update

from ..people import identity_conflict
from .models import RegistryStudent


class RepairRequest(DomainInput):
    same_person_confirmed: StrictBool = Field(
        default=False,
        description=(
            "Správce ověřil, že obě ID patří téže fyzické osobě. "
            "Při změně přiřazení bude účet vyžadovat novou osobní aktivaci. "
            "Pro jinou osobu vydejte samostatný účet."
        ),
    )
    target_person_id: UUID
    reason: str = Field(min_length=1, max_length=1000)


class RepairConfirm(RepairRequest, RevisionCommand):
    legacy_default_fields = frozenset({"same_person_confirmed"})


class History(DomainRead):
    person_id: UUID
    enrollments: int
    memberships: int
    study_events: int
    reports: int
    family_links: int


class AccountHistory(DomainRead):
    active_teams: int = 0
    direct_conversations: int = 0
    authored_messages: int = 0
    uploaded_files: int = 0
    active_calendar_subscriptions: int = Field(default=0, exclude_if=lambda n: n == 0)
    unexpired_timetable_grants: int = Field(default=0, exclude_if=lambda n: n == 0)


def account_history(
    current: DomainService, uid: UUID | None, evidence: list[Any]
) -> AccountHistory:
    result = AccountHistory()
    if not uid:
        return result
    repo = current.repo

    def binding_count(query: Select[Any]) -> int:
        # zmena vazby musi zneplatnit nahled i pri stejnem poctu polozek
        bindings = [digest(tuple(row)) for row in repo.db.execute(query)]
        evidence.append(sorted(bindings))
        return len(bindings)

    files = repo.table("media_files")
    result.uploaded_files = repo.db.execute(
        select(func.count()).select_from(files).where(files.c.uploaded_by == uid)
    ).scalar_one()
    if table_available("timetable_calendar_subscriptions"):
        subscriptions = repo.table("timetable_calendar_subscriptions")
        result.active_calendar_subscriptions = binding_count(
            select(
                subscriptions.c.id,
                subscriptions.c.student_id,
                subscriptions.c.role_code,
            ).where(
                subscriptions.c.owner_id == uid, subscriptions.c.revoked_at.is_(None)
            )
        )
    if table_available("timetable_read_grants"):
        grants = repo.table("timetable_read_grants")
        result.unexpired_timetable_grants = binding_count(
            select(
                grants.c.id,
                grants.c.group_id,
                grants.c.valid_from,
                grants.c.valid_to,
                grants.c.starts_at,
                grants.c.ends_at,
            ).where(
                grants.c.user_id == uid,
                grants.c.revoked_at.is_(None),
                grants.c.ends_at > utcnow(),
            )
        )
    if table_available("communication_team_members"):
        teams = repo.table("communication_team_members")
        messages = repo.table("messages")
        members = repo.table("conversation_members")
        conversations = repo.table("conversations")
        result.active_teams = binding_count(
            select(teams.c.team_id, teams.c.role, teams.c.joined_at).where(
                teams.c.user_id == uid, teams.c.removed_at.is_(None)
            )
        )
        result.authored_messages = repo.db.execute(
            select(func.count()).select_from(messages).where(messages.c.sent_by == uid)
        ).scalar_one()
        result.direct_conversations = binding_count(
            select(members.c.conversation_id, members.c.joined_at, members.c.removed_at)
            .select_from(
                members.join(
                    conversations, conversations.c.id == members.c.conversation_id
                )
            )
            .where(members.c.user_id == uid, conversations.c.kind == "direct")
        )
    return result


class RepairPlan(DomainRead):
    account_history: AccountHistory = Field(default_factory=AccountHistory)
    history_stays_with_account: bool = True
    requires_personal_activation: bool = False
    issue_separate_account: bool = False
    preview_revision: str
    account_id: UUID | None
    source: History
    target: History
    confirmation_available: bool
    reason: str | None
    applied: bool = False


def repair(
    current: DomainService,
    fresh: AccessContext,
    student_id: UUID,
    payload: RepairRequest,
) -> dict[str, Any]:
    for permission in (
        "people.manage",
        "users.manage",
        "school.manage",
        "roles.manage",
    ):
        current.access.require(fresh, permission)
    repo = current.repo

    def plan() -> dict[str, Any]:
        student = repo.entity(RegistryStudent, {"id": student_id})
        source = student.person_id
        assert source is not None
        target = payload.target_person_id
        evidence: list[Any] = [fresh.user.id, payload.reason, student.model_dump()]

        def history(identity: UUID) -> History:
            person = repo.one("persons", id=identity)
            require(
                not person["redirected_to_id"]
                and (identity != target or person["is_active"]),
                "Osoba není dostupná.",
                reason="person_unavailable",
            )
            registry = repo.rows("registry_students", person_id=identity)
            enrollments = repo.rows("class_enrollments", student_id=identity)
            groups = repo.rows("teaching_group_memberships", student_id=identity)
            links = repo.rows("parent_students", student_id=identity) + repo.rows(
                "parent_students", parent_id=identity
            )
            events = (
                repo.rows("registry_study_events", student_id=registry[0]["id"])
                if registry
                else []
            )
            reports = (
                repo.rows("registry_reporting_records", student_id=registry[0]["id"])
                if registry
                else []
            )
            evidence.append(person)
            evidence.append(
                [row["id"] for row in repo.rows("users", person_id=identity)]
            )
            for items in (
                registry,
                enrollments,
                groups,
                links,
                repo.rows("parent_access_grants", student_id=identity),
                repo.rows("parent_access_grants", parent_id=identity),
                events,
                reports,
                repo.rows("school_person_roles", person_id=identity),
                repo.rows("school_import_identities", person_id=identity),
            ):
                evidence.append(sorted(map(digest, items)))
            return History(
                person_id=identity,
                enrollments=len(enrollments),
                memberships=len(groups),
                family_links=len(links),
                study_events=len(events),
                reports=len(reports),
            )

        before = history(source)
        after = history(target)
        users = repo.rows("users", person_id=source)
        uid = users[0]["id"] if users else None
        roles = {
            code: current.access.repo.role_context(code)
            for code in (current.access.repo.role_codes(uid) if uid else [])
        }
        evidence.extend(
            [
                uid,
                roles,
                users[0]["is_active"] if users else None,
                users[0]["activation_pending"] if users else None,
                users[0]["updated_at"] if users else None,
            ]
        )
        impact = account_history(current, uid, evidence)
        bindings = repo.rows("registry_students", linked_user_id=uid) if uid else []
        evidence.extend(
            [
                payload.same_person_confirmed,
                impact.model_dump(),
                sorted(map(digest, bindings)),
            ]
        )
        reason = None
        if source == target:
            if student.linked_user_id == uid or (
                uid and any(row["id"] != student_id for row in bindings)
            ):
                reason = "registry_repair_not_applicable"
        elif not payload.same_person_confirmed:
            reason = "registry_different_person_requires_separate_account"
        elif (
            not uid
            or identity_conflict(repo, source)
            or identity_conflict(repo, target)
            or repo.rows("users", person_id=target)
        ):
            reason = "registry_repair_target_conflict"
        elif (
            (not users[0]["is_active"] and not users[0]["activation_pending"])
            or uid == fresh.user.id
            or "admin" in roles
            or any(scope not in (None, "student") for scope in roles.values())
        ):
            reason = "registry_repair_protected_account"
        elif not repo.rows("school_person_roles", person_id=target, role="student"):
            reason = "student_role_missing"
        revision = digest(evidence)
        result = RepairPlan(
            preview_revision=revision,
            account_history=impact,
            requires_personal_activation=source != target and not reason,
            issue_separate_account=reason
            == "registry_different_person_requires_separate_account",
            source=before,
            target=after,
            account_id=uid,
            confirmation_available=not reason,
            reason=reason,
        )
        if isinstance(payload, RepairConfirm):
            if revision != payload.expected_revision:
                reject("stale_revision", "Obnovte náhled opravy.")
            if reason:
                reject(reason, "Přiřazení nelze opravit.")
            previous = student.linked_user_id
            student.linked_user_id = uid if source == target else None
            repo.add(student)
            repo.flush()
            if source != target and uid:
                user = current.access.repo.user(uid, lock=True)
                if user.person_id != source:
                    reject("stale_revision", "Obnovte náhled opravy.")
                user.person_id = target
                require_new_activation(current, user)
                imports = repo.table("school_import_identities")
                repo.db.execute(
                    update(imports).where(imports.c.user_id == uid).values(user_id=None)
                )
                registry = repo.rows("registry_students", person_id=target)
                if registry:
                    entry = repo.entity(RegistryStudent, {"id": registry[0]["id"]})
                    entry.linked_user_id = uid
                    repo.add(entry)
                    repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.account_repaired",
                "registry_students",
                str(student_id),
                before={
                    "person_id": str(source),
                    "linked_user_id": str(previous) if previous else None,
                },
                after={
                    "account_id": str(uid) if uid else None,
                    "target_person_id": str(target),
                    "same_person_confirmed": payload.same_person_confirmed,
                    "reason": payload.reason,
                    "revision": revision,
                },
                operation="updated",
            )
            result.applied = True
        return result.model_dump(mode="json")

    if isinstance(payload, RepairConfirm):
        return execute(
            repo, fresh, payload, "registry.account_repair", student_id, plan
        )
    return plan()
