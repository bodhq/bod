import type {
  AccountInvitation,
  IssuedAccount,
  RoleRead,
  UserCreate,
  UserPatch,
  UserRead,
} from "@bod/api-client/types.gen";

import {
  createRoleApiV1AdminRolesPost,
  createUserApiV1AdminUsersPost,
  deleteRoleApiV1AdminRolesCodeDelete,
  deleteUserApiV1AdminUsersUserIdDelete,
  generateUsersApiV1AdminUsersGeneratePost,
  permissionsApiV1AdminPermissionsGet,
  reissueInvitationApiV1AdminUsersUserIdInvitationPost,
  resetPasswordApiV1AdminUsersUserIdResetPasswordPost,
  roleCatalogApiV1AdminRoleCatalogGet,
  rolesApiV1AdminRolesGet,
  updateRoleApiV1AdminRolesCodePut,
  updateUserApiV1AdminUsersUserIdPatch,
  userDirectoryApiV1AdminUserDirectoryGet,
} from "@bod/api-client/sdk.gen";
import { type QueryKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { apiClient } from "../../api/client";
import { usePagedRows, usePageSeries } from "../../api/hooks/usePageSeries";
import { PAGE_SIZE } from "../../api/pagination";
import { apiData, apiVoid } from "../../api/result";
import { refreshAuthUser } from "../../auth/session";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { workspaceKey } from "../../records/api";
import { recordQueries } from "../../records/queries";
import { useSearchParams } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { batchLimits, parseAccountBatch } from "../account-batch";
import { getAccount, getAuditPage } from "../api";
import { permissionChanges, roleChanged } from "../role-changes";
import { accountIdentityQuery } from "./useAccountIdentity";

const isCurrentSession = (version: number | undefined) =>
  version === useAuthStore.getState().sessionVersion;

// Chybu zobrazuje příslušný formulář nebo potvrzovací dialog.
const sessionMutation = {
  onMutate: () => useAuthStore.getState().sessionVersion,
};

type Section = "accounts" | "roles" | "audit";

export function useAccessManagement() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const auditScope = { entity: params.get("entity") ?? "", record: params.get("record") ?? "" };
  const [section, setSection] = useQueryValue("section", "accounts");
  const [focusedAccount, setFocusedAccount] = useQueryValue("account");

  const [accountsSearch, setAccountsSearch] = useState("");
  const [accountsFilter, setAccountsFilter] = useState({ status: "all", role: "" });
  const [username, setUsername] = useState("");
  const [batchUsernames, setBatchUsernames] = useState("");
  const [selectedRole, setSelectedRole] = useState(
    () => new URLSearchParams(window.location.search).get("role") ?? "",
  );
  const [issuedAccounts, setIssuedAccounts] = useState<(AccountInvitation | IssuedAccount)[]>([]);
  const [roleCode, setRoleCode] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [roleContext, setRoleContext] = useState<NonNullable<RoleRead["school_role_code"]> | "">(
    "",
  );
  const [rolePermissions, setRolePermissions] = useState<string[]>([]);
  const [original, setEditingRole] = useState<RoleRead | null>(null);
  const editingRole = original?.code ?? null;
  const canManageUsers = user?.permissions?.includes("users.manage") ?? false;
  const canManageRoles = user?.permissions?.includes("roles.manage") ?? false;
  const canAssignRoles = user?.permissions?.includes("accounts.roles.assign") ?? false;
  const canReadAudit = user?.permissions?.includes("audit.read") ?? false;
  const activeSection: Section =
    (section === "accounts" && canManageUsers) ||
    (section === "roles" && canManageRoles) ||
    (section === "audit" && canReadAudit)
      ? section
      : canManageUsers
        ? "accounts"
        : canManageRoles
          ? "roles"
          : "audit";
  const accountsScope = ["access", "users", accountsSearch.trim(), accountsFilter, focusedAccount];
  const auditQueryScope = ["access", "audit", auditScope];
  const accountsQuery = usePageSeries(
    (accountsOffset) => ({
      queryKey: [...accountsScope, accountsOffset],

      queryFn: async ({ signal }) => {
        if (focusedAccount) {
          const account = await getAccount(focusedAccount, signal);
          return { items: account ? [account] : [], total: account ? 1 : 0 };
        }
        return apiData(
          await userDirectoryApiV1AdminUserDirectoryGet({
            client: apiClient,
            signal,
            query: {
              offset: accountsOffset,
              limit: PAGE_SIZE,
              search: accountsSearch.trim(),
              active:
                accountsFilter.status === "all" ? undefined : accountsFilter.status === "active",
              role: accountsFilter.role || undefined,
            },
          }),
        );
      },
      enabled: canManageUsers && activeSection === "accounts",
    }),
    {
      size: PAGE_SIZE,
      count: (p) => p.items.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], items: pages.flatMap((p) => p.items) }),
    },
  );
  const rolesQuery = useQuery({
    queryKey: ["access", "roles"],
    queryFn: async ({ signal }) =>
      apiData(await rolesApiV1AdminRolesGet({ client: apiClient, signal })),
    enabled: canManageRoles && (activeSection === "roles" || activeSection === "accounts"),
  });
  const accountRolesQuery = useQuery({
    queryKey: ["access", "role-catalog"],
    queryFn: async ({ signal }) =>
      apiData(await roleCatalogApiV1AdminRoleCatalogGet({ client: apiClient, signal })),
    enabled: canManageUsers && activeSection === "accounts",
  });
  const permissionsQuery = useQuery({
    queryKey: ["access", "permissions"],
    queryFn: async ({ signal }) =>
      apiData(await permissionsApiV1AdminPermissionsGet({ client: apiClient, signal })),
    enabled: canManageRoles && activeSection === "roles",
  });
  const { entity, record } = auditScope;
  // pokracovani urcuje pocet udalosti na serveru, az potom vybirame shody
  const pages = usePagedRows((offset) => ({
    queryKey: [...auditQueryScope, offset],
    queryFn: ({ signal }) => getAuditPage(offset, signal),
    gcTime: 0,
    enabled: canReadAudit && activeSection === "audit",
  }));
  const auditQuery = {
    ...pages,
    data:
      canReadAudit && activeSection === "audit" && !pages.isError
        ? pages.data?.filter(
            (event) =>
              (!entity || event.entity_type === entity) && (!record || event.entity_id === record),
          )
        : undefined,
  };
  const actorIds = [
    ...new Set(
      (auditQuery.data ?? []).flatMap((event) =>
        event.actor_user_id ? [event.actor_user_id] : [],
      ),
    ),
  ].sort();
  const auditActors = useQuery({
    queryKey: ["access", "users", "audit-actors", actorIds],
    gcTime: 0,
    retry: false,
    enabled: canManageUsers && activeSection === "audit" && actorIds.length > 0,
    queryFn: async ({ signal }) => {
      const names: Record<string, string> = {};
      for (let offset = 0; offset < actorIds.length; offset += 4) {
        signal.throwIfAborted();
        const batch = await Promise.all(
          actorIds
            .slice(offset, offset + 4)
            .map((id) => queryClient.fetchQuery(accountIdentityQuery(id))),
        );
        for (const actor of batch) {
          if (actor) names[actor.id] = actor.name;
        }
      }
      return names;
    },
  });
  const refresh = async (...keys: QueryKey[]) => {
    const scopes = [...keys, ["access", "audit"]];
    if (!keys.includes(workspaceKey)) scopes.push(recordQueries.directory().queryKey);
    await Promise.all(scopes.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  };
  const roleUnavailable =
    !!selectedRole &&
    (!accountRolesQuery.isSuccess ||
      !accountRolesQuery.data.some((role) => role.code === selectedRole));
  const createAccount = useMutation({
    ...sessionMutation,
    mutationFn: async (profile: Partial<UserCreate> = {}) => {
      if (issuedAccounts.length) throw new Error(t("access.credentialsFirst"));
      if (roleUnavailable) throw new Error(t("access.roleUnavailable"));
      const result = await createUserApiV1AdminUsersPost({
        client: apiClient,
        body: {
          ...profile,
          first_name: profile.first_name || null,
          last_name: profile.last_name || null,
          email: profile.email || null,
          username: username.trim(),
          role_codes: selectedRole ? [selectedRole] : [],
        },
      });
      return apiData(result);
    },
    onSuccess: async (invitation, _variables, version) => {
      if (!isCurrentSession(version)) return;
      setIssuedAccounts([invitation]);
      setUsername("");
      await refresh(["access", "users"], workspaceKey);
      if (isCurrentSession(version)) toast.success(t("access.accountCreated"));
    },
  });
  const createAccounts = useMutation({
    ...sessionMutation,
    mutationFn: async () => {
      if (issuedAccounts.length) throw new Error(t("access.credentialsFirst"));
      if (roleUnavailable) throw new Error(t("access.roleUnavailable"));
      const batch = parseAccountBatch(batchUsernames, selectedRole);
      if (batch.issues.length)
        throw new Error(t("access.batchInvalid", { line: batch.issues[0]?.line ?? 1 }));
      if (batch.users.length < batchLimits.min || batch.users.length > batchLimits.max)
        throw new Error(t("access.batchCountError", batchLimits));
      const result = await generateUsersApiV1AdminUsersGeneratePost({
        client: apiClient,
        body: { users: batch.users },
      });
      return apiData(result);
    },
    onSuccess: async (accounts, _variables, version) => {
      if (!isCurrentSession(version)) return;
      setIssuedAccounts(accounts);
      setBatchUsernames("");
      await refresh(["access", "users"], workspaceKey);
      if (isCurrentSession(version))
        toast.success(t("access.accountsCreated", { count: accounts.length }));
    },
  });
  const updateAccount = useMutation({
    ...sessionMutation,
    mutationFn: async ({ account, patch }: { account: UserRead; patch: UserPatch }) => {
      const result = await updateUserApiV1AdminUsersUserIdPatch({
        client: apiClient,
        path: { user_id: account.id },
        body: patch,
      });
      apiVoid(result);
    },
    onSuccess: async (_data, { account, patch }, version) => {
      if (!isCurrentSession(version)) return;
      await refresh(["access", "users"]);
      if (
        isCurrentSession(version) &&
        account.id === user?.id &&
        (patch.role_codes !== undefined || patch.is_active !== undefined)
      )
        await refreshAuthUser(queryClient);
    },
  });
  const deleteAccount = useMutation({
    ...sessionMutation,
    mutationFn: async (account: UserRead) => {
      const result = await deleteUserApiV1AdminUsersUserIdDelete({
        client: apiClient,
        path: { user_id: account.id },
      });
      apiVoid(result);
    },
    onSuccess: async (_data, _variables, version) => {
      if (!isCurrentSession(version)) return;
      await refresh(["access", "users"], workspaceKey);
      if (isCurrentSession(version)) toast.success(t("access.accountDeleted"));
    },
  });
  const resetPassword = useMutation({
    ...sessionMutation,
    mutationFn: async (account: UserRead) => {
      if (account.activation_pending)
        return apiData(
          await reissueInvitationApiV1AdminUsersUserIdInvitationPost({
            client: apiClient,
            path: { user_id: account.id },
          }),
        );
      const result = await resetPasswordApiV1AdminUsersUserIdResetPasswordPost({
        client: apiClient,
        path: { user_id: account.id },
      });
      return apiData(result);
    },
    onSuccess: (result, account, version) => {
      if (isCurrentSession(version)) {
        setIssuedAccounts((previous) => [
          ...previous.filter((issued) => issued.user.id !== account.id),
          { ...result, user: account },
        ]);
      }
    },
  });
  const saveRole = useMutation({
    ...sessionMutation,
    mutationFn: async () => {
      if (original) {
        const version = useAuthStore.getState().sessionVersion;
        const latest = await rolesQuery.refetch({ throwOnError: true });
        const current = latest.data?.find((role) => role.code === original.code);
        const revision = original.revision;
        if (
          !isCurrentSession(version) ||
          !current ||
          revision !== current.revision ||
          roleChanged(original, current)
        ) {
          throw new Error(t("access.roleConflict"));
        }
        const result = await updateRoleApiV1AdminRolesCodePut({
          client: apiClient,
          path: { code: original.code },
          body: {
            expected_revision: revision,
            name: roleName.trim(),
            description: roleDescription.trim() || null,
            permission_codes: rolePermissions,
            school_role_code: roleContext || null,
          },
        });
        if (result.response?.status === 409 && isCurrentSession(version)) {
          await rolesQuery.refetch();
          throw new Error(t("access.roleConflict"));
        }
        apiVoid(result);
      } else {
        const result = await createRoleApiV1AdminRolesPost({
          client: apiClient,
          body: {
            code: roleCode.trim(),
            name: roleName.trim(),
            description: roleDescription.trim() || null,
            permission_codes: rolePermissions,
            school_role_code: roleContext || null,
          },
        });
        apiVoid(result);
      }
    },
    onSuccess: async (_data, _variables, version) => {
      if (!isCurrentSession(version)) return;
      setEditingRole(null);
      setRoleCode("");
      setRoleName("");
      setRoleDescription("");
      setRolePermissions([]);
      setRoleContext("");
      await refresh(
        ["access", "roles"],
        ["access", "role-catalog"],
        ["access", "permissions"],
        ["access", "users"],
      );
      if (isCurrentSession(version)) {
        toast.success(t("access.roleSaved"));
        if (editingRole && user?.roles?.includes(editingRole)) await refreshAuthUser(queryClient);
      }
    },
  });
  const deleteRole = useMutation({
    ...sessionMutation,
    mutationFn: async (role: RoleRead) => {
      const result = await deleteRoleApiV1AdminRolesCodeDelete({
        client: apiClient,
        path: { code: role.code },
      });
      apiVoid(result);
    },
    onSuccess: async (_data, _variables, version) => {
      if (!isCurrentSession(version)) return;
      await refresh(["access", "roles"], ["access", "role-catalog"], ["access", "users"]);
      if (isCurrentSession(version)) toast.success(t("access.roleDeleted"));
    },
  });
  const beginEditRole = (role: RoleRead) => {
    saveRole.reset();
    setEditingRole(role);
    setRoleCode(role.code);
    setRoleName(role.name);
    setRoleDescription(role.description ?? "");
    setRolePermissions(role.permission_codes ?? []);
    setRoleContext(role.school_role_code ?? "");
  };
  const currentRole = rolesQuery.data?.find((role) => role.code === editingRole);
  const roleConflict =
    !!original &&
    rolesQuery.isSuccess &&
    (!currentRole ||
      original.revision !== currentRole.revision ||
      roleChanged(original, currentRole));
  const changes = permissionChanges(original?.permission_codes ?? [], rolePermissions);
  const reapplyPermissions =
    roleConflict &&
    currentRole &&
    original &&
    currentRole.name === original.name &&
    (currentRole.description ?? "") === (original.description ?? "") &&
    (currentRole.school_role_code ?? "") === (original.school_role_code ?? "")
      ? () => {
          const merged = new Set(currentRole.permission_codes);
          for (const code of changes.removed) merged.delete(code);
          for (const code of changes.added) merged.add(code);
          saveRole.reset();
          setEditingRole(currentRole);
          setRolePermissions([...merged]);
        }
      : null;
  const roleDirty = original
    ? roleChanged(original, {
        code: original.code,
        name: roleName,
        description: roleDescription,
        school_role_code: roleContext,
        permission_codes: rolePermissions,
      })
    : !!(roleCode || roleName || roleDescription || roleContext || rolePermissions.length);
  const roleFormUnavailable =
    roleConflict ||
    rolesQuery.isPending ||
    rolesQuery.isError ||
    permissionsQuery.isPending ||
    permissionsQuery.isError;
  const sections: { id: Section; title: string; visible: boolean }[] = [
    { id: "accounts", title: t("access.accounts"), visible: canManageUsers },
    { id: "roles", title: t("access.roles"), visible: canManageRoles },
    { id: "audit", title: t("access.audit"), visible: canReadAudit },
  ];
  const visibleSections = sections.filter((item) => item.visible);
  return {
    setSection,

    focusedAccount,
    showAllAccounts: () => {
      setFocusedAccount("");
      setAccountsFilter({ status: "all", role: "" });
      setAccountsSearch("");
    },

    accountsFilter,
    setAccountsFilter: (value: { status: string; role: string }) => {
      setAccountsFilter(value);
    },
    accountsSearch,
    setAccountsSearch: (value: string) => {
      setAccountsSearch(value);
    },
    auditActors,
    auditScope,
    username,
    setUsername,
    batchUsernames,
    setBatchUsernames,
    selectedRole,
    roleUnavailable,
    setSelectedRole,
    issuedAccounts,
    dismissIssuedAccounts: () => setIssuedAccounts([]),
    roleCode,
    setRoleCode,
    roleName,
    setRoleName,
    roleDescription,
    setRoleDescription,
    roleContext,
    setRoleContext,
    rolePermissions,
    setRolePermissions,
    editingRole,
    setEditingRole,
    canManageUsers,
    canManageRoles,
    canAssignRoles,
    canReadAudit,
    activeSection,
    accountsQuery,
    rolesQuery,
    accountRolesQuery,
    permissionsQuery,
    auditQuery,
    createAccount,
    createAccounts,
    updateAccount,
    deleteAccount,
    resetPassword,
    saveRole,
    deleteRole,
    beginEditRole,
    roleConflict,
    reapplyPermissions,
    permissionChanges: changes,
    incomingPermissions:
      roleConflict && currentRole && original
        ? permissionChanges(original.permission_codes ?? [], currentRole.permission_codes ?? [])
        : null,
    roleDirty,
    roleFormUnavailable,
    visibleSections,
  };
}
