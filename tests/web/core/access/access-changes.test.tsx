import type { RoleRead, UserRead } from "@bod/api-client/types.gen";

import { AccountRolesDialog } from "@core/access/components/AccountRolesDialog";
import { useAccessManagement } from "@core/access/hooks/useAccessManagement";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const base = apiClient.getConfig().baseUrl;
const role: RoleRead = {
  code: "planner",
  name: "Rozvrhář",
  permission_codes: ["read", "edit"],
  revision: "r1",
};
const account: UserRead = {
  id: "p",
  username: "test.student",
  is_active: true,
  must_change_password: false,
  created_at: "2026-09-10T12:00:00Z",
  updated_at: "2026-09-10T12:00:00Z",
  display_name: null,
  first_name: null,
  last_name: null,
  phone: null,
  email: null,
};
const issued = { user: account, activation_code: "example", expires_at: "2030-01-01T10:00:00Z" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: base });
  useAuthStore.setState({ user: null });
});

async function setup(accounts = false) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    ...account,
    id: "admin",
    permissions: accounts ? ["users.manage"] : ["roles.manage"],
  });
  const server = { roles: [role], conflict: false };
  const writes: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1/admin/", "");
    if (req.method === "GET") {
      if (path === "roles") return Response.json(server.roles);
      if (path === "user-directory") return Response.json({ items: [account], total: 1 });
      return Response.json([]);
    }
    writes.push({ path, method: req.method, body: req.body ? await req.json() : null });
    if (server.conflict) {
      server.roles = [{ ...role, name: "Jiný název", revision: "r2" }];
      return new Response(null, { status: 409 });
    }
    return Response.json(path === "users/generate" ? [issued] : issued);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useAccessManagement(), {
    wrapper: ({ children }) => (
      <BrowserRouter>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </BrowserRouter>
    ),
  });
  await waitFor(() =>
    expect(
      accounts ? result.current.accountsQuery.data?.items : result.current.rolesQuery.data,
    ).toEqual(accounts ? [account] : [role]),
  );
  return { result, writes, server };
}

it("reapplies only the local permission delta to the newest revision", async () => {
  const { result, server, writes } = await setup();
  act(() => result.current.beginEditRole(role));
  act(() => result.current.setRolePermissions(["read", "publish"]));
  server.roles = [{ ...role, revision: "r2", permission_codes: ["read", "edit", "extra"] }];
  act(() => result.current.saveRole.mutate());
  await waitFor(() => expect(result.current.roleConflict).toBe(true));
  expect(writes).toEqual([]);
  expect(result.current.incomingPermissions).toEqual({ added: ["extra"], removed: [] });
  act(() => mustExist(result.current.reapplyPermissions)());
  expect(result.current.roleConflict).toBe(false);
  expect(result.current.roleDirty).toBe(true);
  await act(async () => result.current.saveRole.mutateAsync());
  expect(writes).toMatchObject([
    {
      method: "PUT",
      path: "roles/planner",
      body: { expected_revision: "r2", permission_codes: ["read", "extra", "publish"] },
    },
  ]);
  await waitFor(() => expect(result.current.roleDirty).toBe(false));
});

it("refreshes a write conflict without merging across a renamed role", async () => {
  const { result, server, writes } = await setup();
  act(() => result.current.beginEditRole(role));
  act(() => result.current.setRolePermissions([]));
  server.conflict = true;
  act(() => result.current.saveRole.mutate());
  await waitFor(() => expect(result.current.saveRole.isError).toBe(true));
  expect(result.current.roleConflict).toBe(true);
  expect(result.current.reapplyPermissions).toBeNull();
  expect(result.current.rolePermissions).toEqual([]);
  expect(writes).toHaveLength(1);
});

it("trims new role values, clears the editor and deletes by code", async () => {
  const { result, writes } = await setup();
  act(() => {
    result.current.setRoleCode(" planner ");
    result.current.setRoleName(" Rozvrhář ");
    result.current.setRoleDescription("  ");
  });
  await act(async () => result.current.saveRole.mutateAsync());
  expect(result.current.roleCode).toBe("");
  await act(async () => result.current.deleteRole.mutateAsync(role));
  expect(writes).toMatchObject([
    {
      method: "POST",
      path: "roles",
      body: { code: "planner", name: "Rozvrhář", description: null },
    },
    { method: "DELETE", path: "roles/planner" },
  ]);
});

it.each([
  "",
  "test.student\nTEST.student",
  Array.from({ length: 101 }, (_, n) => "user" + n).join("\n"),
])("rejects invalid batches locally (case %#)", async (batch) => {
  const { result, writes } = await setup(true);
  act(() => result.current.setBatchUsernames(batch));
  act(() => result.current.createAccounts.mutate());
  await waitFor(() => expect(result.current.createAccounts.isError).toBe(true));
  expect(writes).toEqual([]);
  expect(result.current.batchUsernames).toBe(batch);
});

it("distinguishes invitation reissue from password reset and keeps only the last code per account", async () => {
  const { result, writes } = await setup(true);
  act(() => result.current.setBatchUsernames("test.student\tEva\tMalá"));
  await act(async () => result.current.createAccounts.mutateAsync());
  await waitFor(() => expect(result.current.issuedAccounts).toEqual([issued]));
  expect(result.current.batchUsernames).toBe("");
  await act(async () =>
    result.current.resetPassword.mutateAsync({ ...account, activation_pending: true }),
  );
  await act(async () => result.current.resetPassword.mutateAsync(account));
  expect(result.current.issuedAccounts).toHaveLength(1);
  act(() => result.current.dismissIssuedAccounts());
  expect(result.current.issuedAccounts).toEqual([]);
  expect(writes).toMatchObject([
    {
      path: "users/generate",
      body: { users: [{ username: "test.student", first_name: "Eva", last_name: "Malá" }] },
    },
    { path: "users/p/invitation" },
    { path: "users/p/reset-password" },
  ]);
});

it("changes and deletes only the selected account", async () => {
  const { result, writes } = await setup(true);
  await act(async () =>
    result.current.updateAccount.mutateAsync({ account, patch: { is_active: false } }),
  );
  await act(async () => result.current.deleteAccount.mutateAsync(account));
  expect(writes).toMatchObject([
    { method: "PATCH", path: "users/p", body: { is_active: false } },
    { method: "DELETE", path: "users/p" },
  ]);
});

async function editRoles(conflict = false) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    ...account,
    id: "admin",
    permissions: ["users.manage", "accounts.roles.assign"],
  });
  const close = vi.fn();
  const writes: unknown[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === "/api/v1/admin/role-catalog") return Response.json([role]);
    if (path === "/api/v1/admin/user-directory")
      return Response.json({ items: [account], total: 1 });
    if (path === "/api/v1/accounts/p/roles") {
      if (req.method === "GET") return Response.json({ role_codes: ["legacy"], revision: "r1" });
      writes.push({ method: req.method, body: await req.json() });
      if (conflict) return new Response(null, { status: 409 });
      return Response.json({ role_codes: ["legacy", "planner"], revision: "r2" });
    }
    return new Response(null, { status: 404 });
  });
  function Editor() {
    return <AccountRolesDialog account={account} model={useAccessManagement()} onClose={close} />;
  }
  render(
    <BrowserRouter>
      <QueryClientProvider client={client}>
        <ConfirmProvider>
          <Editor />
        </ConfirmProvider>
      </QueryClientProvider>
    </BrowserRouter>,
  );
  const planner = await screen.findByRole("checkbox", { name: role.name });
  const save = screen.getByRole("button", { name: "Uložit role účtu" });
  expect(save).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "legacy" })).toBeChecked();
  fireEvent.click(planner);
  return { close, writes, save, client, planner };
}

it.each([
  true,
  false,
])("preserves uncatalogued roles and the reviewed revision on conflict=%s", async (conflict) => {
  const { close, writes, save, client } = await editRoles(conflict);
  await act(async () => {
    client.setQueryData(["access", "account-roles", "p"], {
      revision: "r2",
      role_codes: ["other"],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.queryByRole("checkbox", { name: "other" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "legacy" })).toBeChecked();
  fireEvent.click(save);
  await waitFor(() =>
    expect(writes).toMatchObject([
      {
        method: "PUT",
        body: {
          role_codes: ["legacy", "planner"],
          expected_revision: "r1",
        },
      },
    ]),
  );
  if (conflict) {
    await waitFor(() => expect(save).toBeEnabled());
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: role.name })).toBeChecked();
  } else await waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it("requires confirmation to discard a role change and never sends it", async () => {
  const { planner, close, writes, save } = await editRoles();
  fireEvent.click(planner);
  expect(save).toBeDisabled();
  fireEvent.click(planner);
  fireEvent.click(screen.getByRole("button", { name: "Zahodit změny" }));
  expect(close).not.toHaveBeenCalled();
  const prompt = await screen.findByRole("dialog", { name: "Zahodit rozpracované změny?" });
  fireEvent.click(within(prompt).getByRole("button", { name: "Zahodit změny" }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toEqual([]);
});
