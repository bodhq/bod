from typing import Annotated
from uuid import UUID

from fastapi import Query

from bod_core.access.dependencies import (
    AccessServiceDep,
    Auditor,
    ProfileEditor,
    RolesManager,
    UsersManager,
)
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.schemas import Pagination
from bod_core.people.accounts import (
    AccountIssueCommand,
    AccountIssuePreview,
    AccountIssuePreviewRequest,
    AccountIssueResult,
)
from bod_core.people.routes.accounts import confirm_issuance, preview_issuance
from bod_core.validation import RoleCode

from .models import Permission
from .schemas import (
    AccountInvitation,
    AuditEventRead,
    BatchCreate,
    IssuedAccount,
    PermissionRead,
    ProfilePatch,
    RoleCatalogRead,
    RoleCreate,
    RoleRead,
    RoleWrite,
    UserCreate,
    UserDirectoryQuery,
    UserDirectoryRead,
    UserPatch,
    UserRead,
)

ServiceDep = AccessServiceDep
admin_router = domain_router("/admin", "administration")
profile_router = domain_router("/users", "users")


@profile_router.patch("/me", response_model=UserRead)
def update_profile(
    payload: ProfilePatch, context: ProfileEditor, service: ServiceDep
) -> UserRead:
    return service.update_profile(context, payload)


@admin_router.get("/user-directory", response_model=UserDirectoryRead)
def user_directory(
    context: UsersManager,
    service: ServiceDep,
    filters: Annotated[UserDirectoryQuery, Query()],
) -> UserDirectoryRead:
    return service.user_directory(
        context,
        filters.offset,
        filters.limit,
        filters.search,
        filters.active,
        filters.role,
    )


@admin_router.get("/users", response_model=list[UserRead])
def users(
    context: UsersManager, service: ServiceDep, page: Annotated[Pagination, Query()]
) -> list[UserRead]:
    return service.list_users(context, page.offset, page.limit)


LEGACY_ISSUANCE = (
    "V režimu REQUIRE_ACCOUNT_INVITATIONS vrací 409 account_invitation_required. "
    "Pro výběr existující osoby použij /admin/users/issue-preview a /admin/users/issue."
)


@admin_router.post(
    "/users",
    response_model=AccountInvitation,
    status_code=201,
    description=LEGACY_ISSUANCE,
)
def create_user(
    payload: UserCreate, context: UsersManager, service: ServiceDep
) -> AccountInvitation:
    return service.create_users(context, [payload])[0]


@admin_router.post(
    "/users/generate",
    response_model=list[AccountInvitation],
    status_code=201,
    description=LEGACY_ISSUANCE,
)
def generate_users(
    payload: BatchCreate, context: UsersManager, service: ServiceDep
) -> list[AccountInvitation]:
    return service.create_users(context, payload.users)


@admin_router.post("/users/{user_id}/invitation", response_model=AccountInvitation)
def reissue_invitation(
    user_id: UUID, context: UsersManager, service: ServiceDep
) -> AccountInvitation:
    return service.reissue_invitation(context, user_id)


@admin_router.post(
    "/users/issue-preview",
    response_model=AccountIssuePreview,
    description=(
        "Vyber osobu podle ID nebo ji nejprve výslovně založ přes "
        "POST /people. Shoda jména osoby nepropojuje."
    ),
)
def preview_user_invitations(
    payload: AccountIssuePreviewRequest, context: UsersManager, session: SessionDep
) -> object:
    return preview_issuance(payload, context, session, administration=True)


@admin_router.post("/users/issue", response_model=AccountIssueResult)
def issue_user_invitations(
    payload: AccountIssueCommand, context: UsersManager, session: SessionDep
) -> object:
    return confirm_issuance(payload, context, session, administration=True)


@admin_router.get("/users/{user_id}", response_model=UserRead)
def user(user_id: UUID, context: UsersManager, service: ServiceDep) -> UserRead:
    return service.read_user(context, user_id)


@admin_router.patch(
    "/users/{user_id}",
    response_model=UserRead,
    description=(
        "Čeká-li účet na aktivaci, nelze ho zapnout ani přidat chybějící e-mail. "
        "API vrací 409 s důvodem account_activation_required."
    ),
)
def update_user(
    user_id: UUID, payload: UserPatch, context: UsersManager, service: ServiceDep
) -> UserRead:
    return service.update_user(context, user_id, payload)


@admin_router.post(
    "/users/{user_id}/reset-password",
    response_model=IssuedAccount,
    description=(
        "Pro účet čekající na aktivaci nelze vydat dočasné heslo. "
        "API vrací 409 s důvodem account_activation_required."
    ),
)
def reset_password(
    user_id: UUID, context: UsersManager, service: ServiceDep
) -> IssuedAccount:
    return service.reset_password(context, user_id)


@admin_router.delete("/users/{user_id}", status_code=204)
def delete_user(user_id: UUID, context: UsersManager, service: ServiceDep) -> None:
    service.delete_user(context, user_id)


@admin_router.get("/permissions", response_model=list[PermissionRead])
def permissions(context: RolesManager, service: ServiceDep) -> list[Permission]:
    return service.list_permissions(context)


@admin_router.get("/roles", response_model=list[RoleRead])
def roles(context: RolesManager, service: ServiceDep) -> list[dict[str, object]]:
    return service.list_roles(context)


@admin_router.post("/roles", status_code=201, response_model=RoleRead)
def create_role(
    payload: RoleCreate, context: RolesManager, service: ServiceDep
) -> dict[str, object]:
    return service.write_role(context, payload.code, payload, create=True)


@admin_router.put("/roles/{code}", response_model=RoleRead)
def update_role(
    code: RoleCode, payload: RoleWrite, context: RolesManager, service: ServiceDep
) -> dict[str, object]:
    return service.write_role(context, code, payload)


@admin_router.delete("/roles/{code}", status_code=204)
def delete_role(code: RoleCode, context: RolesManager, service: ServiceDep) -> None:
    service.delete_role(context, code)


@admin_router.get("/audit", response_model=list[AuditEventRead])
def audit(
    context: Auditor, service: ServiceDep, page: Annotated[Pagination, Query()]
) -> list[AuditEventRead]:
    return service.read_audit(context, page.offset, page.limit)


@admin_router.get("/role-catalog", response_model=list[RoleCatalogRead])
def role_catalog(context: CurrentContextDep, service: ServiceDep) -> object:
    permission = next(
        (
            p
            for p in ("users.manage", "school.manage", "roles.manage")
            if p in context.permissions
        ),
        "users.manage",
    )
    service.manage(context, permission)
    return [
        RoleCatalogRead(
            code=role.code,
            name=role.name,
            school_role_code=service.repo.role_context(role.code),
        )
        for role in service.repo.roles()
    ]
