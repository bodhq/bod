import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/school/i18n";
import { StudentRegistryView } from "@modules/school/registry/students/views/StudentRegistryView";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { chooseOption } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const rows = ["Anna", "Petr", "Jana"].map((first_name, index) => ({
  id: String(index),
  person_id: "person-" + index,
  first_name,
  last_name: "Malý",
  link_state: "missing",
  account_status: "missing",
  available_actions: index === 2 ? [] : ["issue"],
}));

function start(permissions = ["accounts.issue", "accounts.roles.assign"]) {
  history.replaceState(null, "", "/app/school?registryFilter=missing");
  useAuthStore.setState({ user: { id: "staff", active_role: "admin", permissions } as User });
  const requests: URL[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    requests.push(url);
    if (url.pathname.endsWith("/students")) {
      const items = url.searchParams.get("q") ? [] : rows;
      return Response.json(items, { headers: { "X-Link-missing": String(items.length) } });
    }
    return Response.json([]);
  });
  mount(<StudentRegistryView />);
  return requests;
}

const check = (name: string) => screen.findByRole<HTMLInputElement>("checkbox", { name });
const issue = () => screen.getByRole<HTMLButtonElement>("button", { name: "Vydat přístupy" });

it("selects only eligible students and clears recipients on closing the batch", async () => {
  start();
  const all = await check("Vybrat žáky (2)");
  expect((await check("Jana Malý")).disabled).toBe(true);
  expect(issue().disabled).toBe(true);
  fireEvent.click(all);
  fireEvent.click(await check("Petr Malý"));
  fireEvent.click(issue());
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByDisplayValue("anna.maly")).toBeTruthy();
  expect(dialog.queryByDisplayValue("petr.maly")).toBeNull();
  expect(dialog.queryByDisplayValue("jana.maly")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Zrušit" }));
  await waitFor(() => expect(issue().disabled).toBe(true));
});

it("resets selection and search when returning from an empty result", async () => {
  const requests = start();
  fireEvent.click(await check("Anna Malý"));
  expect(issue().disabled).toBe(false);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  Eva  " } });
  fireEvent.click(await screen.findByRole("button", { name: "Zrušit filtry" }));
  await screen.findByText("Anna Malý");
  expect(requests.some((url) => url.searchParams.get("q") === "Eva")).toBe(true);
  expect(location.search).not.toContain("registrySearch");
  expect(screen.queryByText("Vydat přístupy")).toBeNull();
});

it("drops a prior selection when filters change", async () => {
  start();
  fireEvent.click(await check("Anna Malý"));
  fireEvent.click(screen.getByRole("button", { name: "Zrušit výběr" }));
  expect(issue().disabled).toBe(true);
  fireEvent.click(await check("Petr Malý"));
  await chooseOption(screen.getByRole("combobox", { name: "Přístup žáka" }), "Všichni (3)");
  await screen.findByText("Petr Malý");
  expect(screen.queryByText("Vydat přístupy")).toBeNull();
});

it.each([
  "accounts.issue",
  "accounts.roles.assign",
])("cannot issue with only %s", async (permission) => {
  start([permission]);
  await screen.findByText("Anna Malý");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByText("Vydat přístupy")).toBeNull();
});
