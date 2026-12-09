import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { AccountsPanel } from "@core/access/components/AccountsPanel";
import { useAccessManagement } from "@core/access/hooks/useAccessManagement";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../render";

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
      if (url.pathname.endsWith("/roles"))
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
  await screen.findByText("Účty na této stránce: 50");
  fireEvent.click(screen.getByRole("radio", { name: "Neaktivní", exact: true }));
  await screen.findByText("Anna Nováková");
  expect(filters.some((query) => query.includes("active=false"))).toBe(true);
  expect(screen.getByText("Neaktivní", { selector: ".ui-badge-label" })).toBeVisible();
  await chooseOption(screen.getByLabelText("Role účtu"), "Učitel");
  await screen.findByText("Žádný účet neodpovídá filtrům");
  await chooseOption(screen.getByLabelText("Role účtu"), "Žák");
  await screen.findByText("Anna Nováková");
  expect(screen.getByText("Nalezené účty: 1")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Zrušit filtry" }));
  await screen.findByText("Účty na této stránce: 50");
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
  render(<Accounts />, { wrapper });
  const reset = await screen.findByRole("button", { name: "Resetovat heslo", hidden: true });
  Object.defineProperty(
    screen.getByLabelText("Akce: anna.novakova", { selector: "section" }),
    "hidePopover",
    { value: vi.fn(), configurable: true },
  );
  fireEvent.click(screen.getByRole("button", { name: "Akce: anna.novakova" }));
  fireEvent.click(reset);
  expect(resets).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Vytvořit dočasné heslo" }));
  await waitFor(() => expect(resets).toBe(1));
  const issued = await screen.findByRole("region", { name: "Nové přihlašovací údaje" });
  expect(issued).toHaveTextContent("anna.novakova");
  expect(issued).toHaveTextContent("new-password");
});
