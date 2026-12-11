import type {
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
  rolesApiV1AdminRolesGet,
  updateRoleApiV1AdminRolesCodePut,
  updateUserApiV1AdminUsersUserIdPatch,
  userApiV1AdminUsersUserIdGet,
  userDirectoryApiV1AdminUserDirectoryGet,
} from "@bod/api-client/sdk.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { apiClient } from "../../api/client";
import { collectPages, PAGE_SIZE } from "../../api/pagination";
import { keepPreviousPage } from "../../api/query-content";
import { apiData, apiVoid } from "../../api/result";
import { refreshAuthUser } from "../../auth/session";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { workspaceKey } from "../../records/api";
import { useSearchParams } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { parseAccountBatch } from "../account-batch";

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
  const accountsScope = ["access", "users", accountsSearch, accountsFilter];
  const auditQueryScope = ["access", "audit", auditScope];
  const accountsQuery = useQuery({
    queryKey: [...accountsScope, accountsOffset],
    placeholderData: keepPreviousPage(accountsScope),
    queryFn: async ({ signal }) =>
      apiData(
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
      ),
    enabled: canManageUsers && activeSection === "accounts",
  });
  const rolesQuery = useQuery({
    queryKey: ["access", "roles"],
    queryFn: async ({ signal }) =>
      apiData(await rolesApiV1AdminRolesGet({ client: apiClient, signal })),
    enabled: canManageRoles && (activeSection === "roles" || activeSection === "accounts"),
  });
  const permissionsQuery = useQuery({
    queryKey: ["access", "permissions"],
    queryFn: async ({ signal }) =>
      apiData(await permissionsApiV1AdminPermissionsGet({ client: apiClient, signal })),
    enabled: canManageRoles && ["roles", "audit"].includes(activeSection),
  });
  const auditQuery = useQuery({
    queryKey: [...auditQueryScope, auditOffset],
    placeholderData: keepPreviousPage(auditQueryScope),
    queryFn: async ({ signal }) => {
      if (auditScope.entity || auditScope.record) {
        const rows = await collectPages(
          async (offset, limit) =>
            apiData(
              await auditApiV1AdminAuditGet({
                client: apiClient,
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        );
        return rows
          .filter(
            (event) =>
              (!auditScope.entity || event.entity_type === auditScope.entity) &&
              (!auditScope.record || event.entity_id === auditScope.record),
          )
          .slice(auditOffset, auditOffset + PAGE_SIZE);
      }
      return apiData(
        await auditApiV1AdminAuditGet({
          client: apiClient,
          signal,
          query: { offset: auditOffset, limit: PAGE_SIZE },
        }),
      );
    },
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
    queryKey: ["access", "audit-actors", actorIds],
    enabled: canManageUsers && activeSection === "audit" && actorIds.length > 0,
    queryFn: async ({ signal }) => {
      const users: UserRead[] = [];
      for (let offset = 0; offset < actorIds.length; offset += 4) {
        signal.throwIfAborted();
        const batch = await Promise.all(
          actorIds.slice(offset, offset + 4).map(async (id) => {
            const result = await userApiV1AdminUsersUserIdGet({
              client: apiClient,
              signal,
              path: { user_id: id },
            });
            if (result.response?.status === 404) return null;
            return apiData(result);
          }),
        );
        users.push(...batch.filter((actor): actor is UserRead => actor !== null));
      }
      return Object.fromEntries(
        users.map((actor) => [
          actor.id,
          actor.display_name ||
            [actor.first_name, actor.last_name].filter(Boolean).join(" ") ||
            actor.username,
        ]),
      );
    },
  });
  const refresh = async (...keys: string[][]) => {
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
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
      await refresh(["access", "roles"], ["access", "permissions"], ["access", "users"]);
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
      await refresh(["access", "roles"], ["access", "users"]);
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
    canReadAudit,
    activeSection,
    accountsQuery,
    rolesQuery,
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
