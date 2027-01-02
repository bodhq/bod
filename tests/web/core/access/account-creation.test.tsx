import type { User } from "@core/auth/api";

import { AccountCreation } from "@core/access/components/AccountCreation";
import { useAccessManagement } from "@core/access/hooks/useAccessManagement";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

function Creation() {
  return <AccountCreation model={useAccessManagement()} />;
}

async function setup(role = "") {
  history.replaceState(null, "", "/app/access?role=" + role);
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "staff", permissions: ["users.manage", "accounts.roles.assign"] } as User,
  });
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/role-catalog")) return Response.json([{ code: "teacher", name: "Učitel" }]);
    if (req.method === "GET") return Response.json({ items: [], total: 0 });
    writes.push(req.clone());
    return Response.json(
      path.endsWith("/generate") ? [{ username: "test.user" }] : { username: "test.user" },
    );
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <Creation />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const open = screen.getByRole("button", { name: "Vytvořit nové účty" });
  fireEvent.click(open);
  const dialog = within(screen.getByRole("dialog"));
  const select = dialog.getByRole("combobox", { name: "Role nových účtů" });
  await waitFor(() => expect(select).toBeEnabled());
  return { writes, dialog, open, select };
}

it("validates the preview and submits the reviewed batch with the selected role", async () => {
  const { dialog, open, select, writes } = await setup();
  await chooseOption(select, "Učitel");
  const list = dialog.getByRole("textbox");
  const submit = dialog.getByRole("button", { name: "Vytvořit účty" });
  const change = (value: string) => fireEvent.change(list, { target: { value } });
  change("test.user\ntest.user");
  expect(dialog.getByText(/se v seznamu opakuje/)).toBeVisible();
  expect(submit).toBeDisabled();
  change("test.user\tEva\tNová\teva@example.org\nstudent");
  expect(dialog.getByText("Eva Nová")).toBeVisible();
  fireEvent.click(submit);
  await waitFor(() => expect(open).toBeDisabled());
  expect(writes).toHaveLength(1);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    users: [
      {
        username: "test.user",
        first_name: "Eva",
        last_name: "Nová",
        email: "eva@example.org",
        role_codes: ["teacher"],
      },
      { username: "student", first_name: null, role_codes: ["teacher"] },
    ],
  });
});

it("uses the API length limits and the single profile only", async () => {
  const { dialog, writes } = await setup();
  fireEvent.click(dialog.getByText("Jeden účet"));
  for (const [name, value, limit] of [
    ["Přihlašovací jméno", "test.user", 64],
    ["Jméno", "Eva", 100],
    ["Příjmení", "Nová", 100],
    ["E-mail", "eva@example.org", 254],
  ] as const) {
    const field = dialog.getByRole<HTMLInputElement>("textbox", { name });
    expect(field.maxLength).toBe(limit);
    fireEvent.change(field, { target: { value } });
  }
  fireEvent.click(dialog.getByRole("button", { name: "Vytvořit účet" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toEqual({
    username: "test.user",
    first_name: "Eva",
    last_name: "Nová",
    email: "eva@example.org",
    role_codes: [],
  });
});

it("blocks a preselected role absent from the current catalog", async () => {
  const { dialog, writes } = await setup("retired");
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "test.user" } });
  const submit = dialog.getByRole("button", { name: "Vytvořit účty" });
  expect(submit).toBeDisabled();
  fireEvent.click(submit);
  expect(writes).toHaveLength(0);
});
