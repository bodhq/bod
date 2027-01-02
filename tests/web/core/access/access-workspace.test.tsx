import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { AccountsPanel } from "@core/access/components/AccountsPanel";
import { RolesPanel } from "@core/access/components/RolesPanel";
import { useAccessManagement } from "@core/access/hooks/useAccessManagement";
import AccessView from "@core/access/views/AccessView";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { chooseOption, openActions, render } from "../../render";

vi.mock("@core/ui/feedback/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function Accounts() {
  return <AccountsPanel model={useAccessManagement()} />;
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <ConfirmProvider>{children}</ConfirmProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "admin", permissions: ["users.manage", "roles.manage"] } as User,
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: "" });
  vi.unstubAllGlobals();
});

it("combines account status and role across API pages", async () => {
  const filters: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      if (url.pathname.endsWith("/role-catalog"))
        return Response.json([
          { code: "teacher", name: "Učitel" },
          { code: "student", name: "Žák" },
        ]);
      const offset = Number(url.searchParams.get("offset"));
      if (url.pathname.endsWith("/user-directory")) {
        filters.push(url.search);
        const items = !url.searchParams.has("active")
          ? Array.from({ length: 50 }, (_, i) => ({
              id: `user-${i}`,
              username: `ucitel${i}`,
              is_active: true,
              roles: ["teacher"],
            }))
          : url.searchParams.get("role") === "teacher"
            ? []
            : [
                {
                  id: "last",
                  username: "neaktivni.zak",
                  display_name: "Anna Nováková",
                  is_active: false,
                  roles: ["student"],
                },
              ];
        return Response.json({ items, total: items.length });
      }
      return Response.json(
        offset === 0
          ? Array.from({ length: 50 }, (_, i) => ({
              id: `user-${i}`,
              username: `ucitel${i}`,
              is_active: true,
              roles: ["teacher"],
            }))
          : [
              {
                id: "last",
                username: "neaktivni.zak",
                display_name: "Anna Nováková",
                is_active: false,
                roles: ["student"],
              },
            ],
      );
    }),
  );
  render(<Accounts />, { wrapper });
  await screen.findByText("Načtené účty: 50");
  fireEvent.click(screen.getByRole("radio", { name: "Neaktivní" }));
  await screen.findByText("Anna Nováková");
  expect(filters.some((query) => query.includes("active=false"))).toBe(true);
  expect(screen.getByText("Neaktivní", { selector: ".ui-badge-label" })).toBeVisible();
  await chooseOption(screen.getByLabelText("Role účtu"), "Učitel");
  await screen.findByText("Žádný účet neodpovídá filtrům");
  await chooseOption(screen.getByLabelText("Role účtu"), "Žák");
  await screen.findByText("Anna Nováková");
  expect(screen.getByText("Nalezené účty: 1")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Zrušit filtry" }));
  await screen.findByText("Načtené účty: 50");
});

it("requires confirmation before replacing a password and labels the issued password with its owner", async () => {
  let resets = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      if (input.method === "POST") {
        resets++;
        return Response.json({ temporary_password: "new-password" });
      }
      if (input.url.endsWith("/roles")) return Response.json([]);
      const items = [{ id: "anna", username: "anna.novakova", is_active: true, roles: [] }];
      return Response.json(
        new URL(input.url).pathname.endsWith("/user-directory")
          ? { items, total: items.length }
          : items,
      );
    }),
  );
  render(<AccessView />, { wrapper });
  openActions(await screen.findByRole("button", { name: "Akce: anna.novakova" }));
  const reset = screen.getByRole("button", { name: "Resetovat heslo", hidden: true });
  fireEvent.click(reset);
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Vytvořit dočasné heslo" }));
  await waitFor(() => expect(resets).toBe(1));
  const issued = await screen.findByRole("region", { name: "Nové přihlašovací údaje" });
  expect(issued).toHaveTextContent("anna.novakova");
  expect(issued).toHaveTextContent("new-password");
  act(() =>
    useAuthStore.getState().setSessionUser({
      ...mustExist(useAuthStore.getState().user),
      id: "another-admin",
    }),
  );
  expect(screen.queryByRole("region", { name: "Nové přihlašovací údaje" })).toBeNull();
  expect(document.body).not.toHaveTextContent("new-password");
});

it("offers a replacement code instead of password reset for a pending account", async () => {
  let resets = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      if (input.method === "POST") {
        expect(new URL(input.url).pathname).toBe("/api/v1/admin/users/anna/invitation");
        resets++;
        return Response.json({ activation_code: "new-code", expires_at: "2030-01-01T10:00:00Z" });
      }
      if (input.url.endsWith("/roles")) return Response.json([]);
      const items = [
        {
          id: "anna",
          username: "anna.novakova",
          is_active: false,
          activation_pending: true,
          roles: [],
        },
      ];
      return Response.json(
        new URL(input.url).pathname.endsWith("/user-directory")
          ? { items, total: items.length }
          : items,
      );
    }),
  );
  render(<Accounts />, { wrapper });
  openActions(await screen.findByRole("button", { name: "Akce: anna.novakova" }));
  expect(screen.queryByRole("button", { name: "Resetovat heslo", hidden: true })).toBeNull();
  const reset = screen.getByRole("button", { name: "Vydat nový kód", hidden: true });
  fireEvent.click(reset);
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Vydat nový kód" }));
  await waitFor(() => expect(resets).toBe(1));
  const issued = await screen.findByRole("region", { name: "Nové přihlašovací údaje" });
  expect(issued).toHaveTextContent("anna.novakova");
  expect(issued).toHaveTextContent("new-code");
});

function Roles() {
  return <RolesPanel model={useAccessManagement()} />;
}

it("keeps local edits and stops a stale role update before PUT", async () => {
  useAuthStore.setState({ user: { id: "admin", permissions: ["roles.manage"] } as User });
  let changed = false;
  const writes: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      if (input.method !== "GET") writes.push(input.method);
      if (input.url.endsWith("/permissions"))
        return Response.json([
          { code: "audit.read", description: "Audit" },
          { code: "profile.self.read", description: "Profil" },
        ]);
      return Response.json([
        {
          code: "reviewer",
          name: "Kontrola",
          permission_codes: changed ? ["profile.self.read"] : ["school.identity.reveal"],
        },
      ]);
    }),
  );
  render(<Roles />, { wrapper });
  fireEvent.click(await screen.findByRole("button", { name: "Upravit" }));
  const box = await screen.findByLabelText("Číst údaje o událostech napříč agendami");
  fireEvent.click(box);
  expect(await screen.findByText("Změny oprávnění po uložení")).toBeTruthy();
  changed = true;
  fireEvent.click(screen.getByRole("button", { name: "Uložit roli" }));
  const notice = await screen.findByText(/Role se mezitím změnila/);
  await waitFor(() => expect(document.activeElement).toBe(notice));
  expect((box as HTMLInputElement).checked).toBe(true);
  expect(writes).toEqual([]);
  expect(screen.getByText("Mezitím uložená oprávnění")).toBeTruthy();
  expect(screen.getByText("Odebráno")).toBeTruthy();
  expect(screen.getByText("Přidáno")).toBeTruthy();
  expect(screen.getByText("school.identity.reveal")).toBeTruthy();
  const merge = screen.getByRole("button", { name: "Převzít nová práva a zachovat úpravy" });
  await waitFor(() => expect((merge as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(merge);
  expect(screen.queryByText("Mezitím uložená oprávnění")).toBeNull();
  expect(screen.queryByText("school.identity.reveal")).toBeNull();
  expect((screen.getByLabelText("Číst vlastní profil") as HTMLInputElement).checked).toBe(true);
  expect((box as HTMLInputElement).checked).toBe(true);
  expect(writes).toEqual([]);
});

async function roleDirectory() {
  useAuthStore.setState({ user: { id: "admin", permissions: ["roles.manage"] } as User });
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    if (request.method !== "GET") {
      writes.push(request.clone());
      return request.method === "DELETE"
        ? new Response(null, { status: 204 })
        : Response.json(await request.json());
    }
    return Response.json(
      request.url.endsWith("/permissions")
        ? [{ code: "audit.read", description: "Audit" }]
        : [{ code: "review", name: "Kontrola", description: "Revize", permission_codes: [] }],
    );
  });
  render(<Roles />, { wrapper });
  await screen.findByText("Kontrola");
  return writes;
}

it("validates the role code and description before creating a role", async () => {
  const writes = await roleDirectory();
  fireEvent.click(screen.getByText("Nová role"));
  const field = (name: string) => screen.getByRole("textbox", { name });
  const save = screen.getByRole("button", { name: "Uložit roli" });
  fireEvent.change(field("Název role"), { target: { value: " Revizor " } });
  const code = field("Kód role");
  for (const value of ["a", "1abc", "a?", "a".repeat(65)]) {
    fireEvent.change(code, { target: { value } });
    expect(save).toBeDisabled();
  }
  fireEvent.change(code, { target: { value: "audit.read-only" } });
  expect(code).toBeValid();
  const description = field("Popis");
  expect(description).toHaveAttribute("maxlength", "4000");
  fireEvent.change(description, { target: { value: "A".repeat(4001) } });
  expect(save).toBeDisabled();
  fireEvent.change(description, { target: { value: "A".repeat(4000) } });
  fireEvent.click(screen.getByLabelText("Číst údaje o událostech napříč agendami"));
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("POST");
  expect(await mustExist(writes[0]).json()).toEqual({
    code: "audit.read-only",
    name: "Revizor",
    description: "A".repeat(4000),
    permission_codes: ["audit.read"],
    school_role_code: null,
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("filters by description and deletes only the confirmed role", async () => {
  const writes = await roleDirectory();
  const search = screen.getByRole("searchbox", { name: "Hledat roli" });
  fireEvent.change(search, { target: { value: "missing" } });
  expect(screen.queryByText("Kontrola")).toBeNull();
  fireEvent.change(search, { target: { value: "revize" } });
  openActions(screen.getByRole("button", { name: "Akce: Kontrola" }));
  fireEvent.click(screen.getByText("Odstranit"));
  await screen.findByText("Odstranit roli?");
  expect(writes).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Odstranit" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("DELETE");
  expect(new URL(mustExist(writes[0]).url).pathname).toMatch(/roles\/review$/);
});

it("drops a cancelled role draft without reusing its permissions", async () => {
  const writes = await roleDirectory();
  fireEvent.click(screen.getByText("Nová role"));
  const dialog = screen.getByRole("dialog");
  const cancel = () => fireEvent(dialog, new Event("cancel", { cancelable: true }));
  fireEvent.change(screen.getByRole("textbox", { name: "Název role" }), {
    target: { value: "Citlivá role" },
  });
  fireEvent.click(screen.getByLabelText("Číst údaje o událostech napříč agendami"));
  cancel();
  const discard = screen
    .getAllByRole("button", { name: "Zahodit změny" })
    .find((node) => !dialog.contains(node));
  fireEvent.click(mustExist(discard));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  fireEvent.click(screen.getByText("Nová role"));
  expect(screen.getByRole("textbox", { name: "Název role" })).toHaveValue("");
  expect(screen.getByLabelText("Číst údaje o událostech napříč agendami")).not.toBeChecked();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes).toEqual([]);
});
