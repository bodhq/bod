import type {
  AuditEventRead,
  IssuedAccount,
  RoleRead,
  UserCreate,
  UserPatch,
  UserRead,
} from "@bod/api-client/types.gen";

import {
  auditApiV1AdminAuditGet,
  createRoleApiV1AdminRolesPost,
  createUserApiV1AdminUsersPost,
  deleteRoleApiV1AdminRolesCodeDelete,
  deleteUserApiV1AdminUsersUserIdDelete,
  generateUsersApiV1AdminUsersGeneratePost,
  permissionsApiV1AdminPermissionsGet,
  resetPasswordApiV1AdminUsersUserIdResetPasswordPost,
  roleCatalogApiV1AdminRoleCatalogGet,
  rolesApiV1AdminRolesGet,
  updateRoleApiV1AdminRolesCodePut,
  updateUserApiV1AdminUsersUserIdPatch,
  userDirectoryApiV1AdminUserDirectoryGet,
} from "@bod/api-client/sdk.gen";
import { type QueryKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiClient } from "../../api/client";
import { collectPages, PAGE_SIZE } from "../../api/pagination";
import { keepPreviousPage } from "../../api/query-content";
import { apiData, apiVoid } from "../../api/result";
import { refreshAuthUser } from "../../auth/session";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { workspaceKey } from "../../records/api";
import { recordQueries } from "../../records/queries";
import { useSearchParams } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { parseAccountBatch } from "../account-batch";
import { getAccount } from "../api";
import { accountIdentityQuery } from "./useAccountIdentity";

const isCurrentSession = (version: number | undefined) =>
  version === useAuthStore.getState().sessionVersion;

const sessionMutation = {
  onMutate: () => useAuthStore.getState().sessionVersion,
  onError: (error: Error, _variables: unknown, version: number | undefined) => {
    if (isCurrentSession(version)) toast.error(error.message);
  },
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
  const [accountsOffset, setAccountsOffset] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const auditScopeKey = JSON.stringify(auditScope);
  const previousAuditScope = useRef(auditScopeKey);
  useEffect(() => {
    if (previousAuditScope.current !== auditScopeKey) {
      previousAuditScope.current = auditScopeKey;
      setAuditOffset(0);
    }
  }, [auditScopeKey]);
  const [accountsSearch, setAccountsSearch] = useState("");
  const [accountsFilter, setAccountsFilter] = useState({ status: "all", role: "" });
  const [username, setUsername] = useState("");
  const [batchUsernames, setBatchUsernames] = useState("");
  const [selectedRole, setSelectedRole] = useState(
    () => new URLSearchParams(window.location.search).get("role") ?? "",
  );
  const [issuedAccounts, setIssuedAccounts] = useState<IssuedAccount[]>([]);
  const [roleCode, setRoleCode] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [roleContext, setRoleContext] = useState<NonNullable<RoleRead["school_role_code"]> | "">(
    "",
  );
  const [rolePermissions, setRolePermissions] = useState<string[]>([]);
  const [editingRole, setEditingRole] = useState<string | null>(null);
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
  const accountsQuery = useQuery({
    queryKey: [...accountsScope, accountsOffset],
    placeholderData: keepPreviousPage(accountsScope),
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
  });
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
    enabled: canManageRoles && ["roles", "audit"].includes(activeSection),
  });
  const { entity, record } = auditScope;
  const filtered = !!(entity || record);
  const selectAuditPage = useCallback(
    (rows: AuditEventRead[]) => {
      if (!entity && !record) return rows;
      const page: AuditEventRead[] = [];
      let matched = 0;
      for (const event of rows) {
        if ((entity && event.entity_type !== entity) || (record && event.entity_id !== record))
          continue;
        if (matched++ < auditOffset) continue;
        page.push(event);
        if (page.length === PAGE_SIZE) break;
      }
      return page;
    },
    [entity, record, auditOffset],
  );
  const auditQuery = useQuery({
    queryKey: filtered ? ["access", "audit", "all"] : [...auditQueryScope, auditOffset],
    placeholderData: filtered ? undefined : keepPreviousPage(auditQueryScope),
    queryFn: ({ signal }) => {
      const load = async (offset: number, limit: number) =>
        apiData(
          await auditApiV1AdminAuditGet({ client: apiClient, signal, query: { offset, limit } }),
        );
      // api podporuje jen strankovani, filtry proto sdileji jednu kopii protokolu
      return filtered ? collectPages(load, signal) : load(auditOffset, PAGE_SIZE);
    },
    select: selectAuditPage,
    enabled: canReadAudit && activeSection === "audit",
  });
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
  const createAccount = useMutation({
    ...sessionMutation,
    mutationFn: async (profile: Partial<UserCreate> = {}) => {
      if (issuedAccounts.length) throw new Error(t("access.credentialsFirst"));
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
    onSuccess: async ({ temporary_password, user: issuedUser }, _variables, version) => {
      if (!isCurrentSession(version)) return;
      setIssuedAccounts([{ user: issuedUser, temporary_password }]);
      setUsername("");
      await refresh(["access", "users"], workspaceKey);
      if (isCurrentSession(version)) toast.success(t("access.accountCreated"));
    },
  });
  const createAccounts = useMutation({
    ...sessionMutation,
    mutationFn: async () => {
      if (issuedAccounts.length) throw new Error(t("access.credentialsFirst"));
      const batch = parseAccountBatch(batchUsernames, selectedRole);
      if (batch.issues.length)
        throw new Error(t("access.batchInvalid", { line: batch.issues[0]?.line ?? 1 }));
      if (batch.users.length < 1 || batch.users.length > 100)
        throw new Error(t("access.batchCountError"));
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
      const result = await resetPasswordApiV1AdminUsersUserIdResetPasswordPost({
        client: apiClient,
        path: { user_id: account.id },
      });
      return apiData(result);
    },
    onSuccess: ({ temporary_password }, account, version) => {
      if (isCurrentSession(version)) {
        setIssuedAccounts((previous) => [
          ...previous.filter((issued) => issued.user.id !== account.id),
          { user: account, temporary_password },
        ]);
      }
    },
  });
  const saveRole = useMutation({
    ...sessionMutation,
    mutationFn: async () => {
      if (editingRole) {
        const result = await updateRoleApiV1AdminRolesCodePut({
          client: apiClient,
          path: { code: editingRole },
          body: {
            name: roleName.trim(),
            description: roleDescription.trim() || null,
            permission_codes: rolePermissions,
            school_role_code: roleContext || null,
          },
        });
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
    setEditingRole(role.code);
    setRoleCode(role.code);
    setRoleName(role.name);
    setRoleDescription(role.description ?? "");
    setRolePermissions(role.permission_codes ?? []);
    setRoleContext(role.school_role_code ?? "");
  };
  const original = rolesQuery.data?.find((role) => role.code === editingRole);
  const roleDirty = editingRole
    ? !!original &&
      (roleName !== original.name ||
        roleDescription !== (original.description ?? "") ||
        roleContext !== (original.school_role_code ?? "") ||
        [...rolePermissions].sort().join("\n") !==
          [...(original.permission_codes ?? [])].sort().join("\n"))
    : !!(roleCode || roleName || roleDescription || roleContext || rolePermissions.length);
  const roleFormUnavailable =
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
    accountsOffset,
    focusedAccount,
    showAllAccounts: () => {
      setFocusedAccount("");
      setAccountsFilter({ status: "all", role: "" });
      setAccountsSearch("");
      setAccountsOffset(0);
    },
    setAccountsOffset,
    auditOffset,
    setAuditOffset,
    accountsFilter,
    setAccountsFilter: (value: { status: string; role: string }) => {
      setAccountsFilter(value);
      setAccountsOffset(0);
    },
    accountsSearch,
    setAccountsSearch: (value: string) => {
      setAccountsSearch(value);
      setAccountsOffset(0);
    },
    auditActors,
    auditScope,
    username,
    setUsername,
    batchUsernames,
    setBatchUsernames,
    selectedRole,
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
    roleDirty,
    roleFormUnavailable,
    visibleSections,
  };
}
