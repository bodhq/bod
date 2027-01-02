import type {
  BatchPlan,
  ChannelRead,
  PermissionPlan,
  PermissionSelection,
  TeamRead,
} from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import { ChannelPermissions } from "@modules/communication/teams/components/ChannelPermissions";
import { TeamMembers } from "@modules/communication/teams/components/TeamMembers";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

vi.mock("@core/records/hooks/useRecordOptions", () => ({
  useRecordOptions: () => ({ rows: [] }),
}));

const endpoint = "/api/v1/communication/teams/team";
const created_at = "2026-10-12T08:00:00Z";
const channel: ChannelRead = {
  id: "club",
  team_id: "team",
  conversation_id: "chat",
  created_at,
  created_by: "owner",
  name: "Kroužek",
  can_manage: true,
};
const permissions = ["owner", "writer", "reader", "moderator", "hidden"].map((user_id) => ({
  user_id,
  role: user_id === "owner" ? "owner" : "member",
  origin: "explicit",
  can_read: user_id !== "hidden",
  can_write: ["owner", "writer", "moderator"].includes(user_id),
  can_pin: user_id === "moderator",
  can_moderate: user_id === "moderator",
}));
const members = permissions.map(({ user_id, role }) => ({
  user_id,
  role,
  name: user_id,
  handle: user_id,
  display_label: user_id,
  can_start_dm: false,
  joined_at: created_at,
}));
const initialBase = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  apiClient.setConfig({ baseUrl: initialBase });
});

const team: TeamRead = {
  id: "team",
  created_at,
  created_by: "owner",
  can_manage: true,
  name: "Škola",
  context_date: null,
  school_year_id: null,
  subject_id: null,
  group_id: null,
  kind: "project",
  my_role: "owner",
};

function setup(overrides: Partial<PermissionPlan> = {}, manage = true, batch?: Partial<BatchPlan>) {
  const reads: string[] = [];
  const previews: PermissionSelection[] = [];
  const writes: unknown[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "GET") {
      reads.push(path);
      if (path === endpoint + "/members") return Response.json(members);
      if (path === endpoint + "/channels/club/permissions") return Response.json(permissions);
    }
    if (path === endpoint + "/members/preview") {
      return Response.json({
        added: [],
        removed: ["writer"],
        retained: ["owner", "reader", "moderator", "hidden"],
        blockers: [],
        channels: {},
        unavailable: {},
        preview_revision: "a".repeat(64),
        confirmation_available: true,
        ...batch,
      } satisfies BatchPlan);
    }
    if (path === endpoint + "/members/confirm") {
      writes.push(await req.json());
      return Response.json({ removed: ["writer"] });
    }
    if (path === endpoint + "/channels/club/permissions/preview") {
      const selection: PermissionSelection = await req.json();
      previews.push(selection);
      return Response.json({
        count: selection.rules?.length ?? 0,
        preview_revision: String(previews.length).padStart(64, "0"),
        confirmation_available: true,
        ...overrides,
      } satisfies PermissionPlan);
    }
    if (path === endpoint + "/channels/club/permissions/confirm") {
      writes.push(await req.json());
      return Response.json({
        count: 1,
        preview_revision: "2".padStart(64, "0"),
        confirmation_available: true,
      });
    }
    throw new Error(path);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (allowed: boolean) => (
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        {batch ? (
          <TeamMembers team={{ ...team, can_manage: allowed }} />
        ) : (
          <ChannelPermissions teamName="Škola" channel={{ ...channel, can_manage: allowed }} />
        )}
      </ConfirmProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(view(manage));
  return { client, reads, previews, writes, revoke: () => rerender(view(false)) };
}

async function grant() {
  fireEvent.click(await screen.findByRole("checkbox", { name: /hidden/ }));
  fireEvent.click(screen.getByRole("radio", { name: "Jen číst" }));
}

const save = () => screen.getByRole("button", { name: "Uložit změny (1)" });
const history = () => screen.getByRole("checkbox", { name: /Zpřístupnit i starší/ });

async function removeWriter() {
  fireEvent.click(await screen.findByRole("radio", { name: "Odebrat" }));
  expect(screen.queryByRole("checkbox", { name: /owner/ })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "writ" } });
  expect(screen.queryByRole("checkbox", { name: /reader/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /writer/ }));
}

it("confirms removal of the exact team member after explicit review", async () => {
  const { writes } = setup({}, true, {});
  await removeWriter();
  const submit = screen.getByRole("button", { name: "Odebrat z týmu (1)" });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  expect(writes).toEqual([]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Odebrat" }));
  await waitFor(() =>
    expect(writes).toEqual([
      {
        command_id: expect.any(String),
        expected_revision: "a".repeat(64),
        selection: { operation: "remove", user_ids: ["writer"] },
      },
    ]),
  );
});

it.each([
  { removed: ["reader"] },
  { removed: ["writer", "writer"] },
  { added: ["hidden"] },
  { preview_revision: "" },
  { preview_revision: "invalid" },
  { blockers: ["communication_member_unavailable"] },
])("prevents a mismatched team removal %o", async (plan) => {
  const { writes } = setup({}, true, plan);
  await removeWriter();
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("button", { name: /Odebrat z týmu/ })).toBeDisabled();
  expect(writes).toEqual([]);
});

it("does not load team membership or access rules without channel management", async () => {
  const { reads, client } = setup({}, false);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(reads).toEqual([]);
});

it("limits new readers to new posts until explicit consent and confirms the fresh revision", async () => {
  const { previews, writes } = setup();
  await grant();
  await waitFor(() => expect(save()).toBeEnabled());
  expect(previews[0]?.rules).toEqual([
    {
      user_id: "hidden",
      can_read: true,
      can_write: false,
      can_pin: false,
      can_moderate: false,
      history_access: "since_join",
    },
  ]);
  fireEvent.click(history());
  await waitFor(() => expect(previews[1]?.rules?.[0]?.history_access).toBe("all"));
  await waitFor(() => expect(save()).toBeEnabled());
  fireEvent.click(save());
  await waitFor(() =>
    expect(writes).toEqual([
      {
        selection: previews[1],
        expected_revision: "2".padStart(64, "0"),
        command_id: expect.any(String),
      },
    ]),
  );
  await waitFor(() =>
    expect(screen.queryByRole("checkbox", { name: /Zpřístupnit i starší/ })).toBeNull(),
  );
});

it("drops consent after a change of access and removes the editor on revocation", async () => {
  const { previews, writes, revoke } = setup();
  await grant();
  fireEvent.click(history());
  await waitFor(() => expect(previews.at(-1)?.rules?.[0]?.history_access).toBe("all"));
  fireEvent.click(screen.getByRole("radio", { name: "Číst a psát" }));
  expect(history()).not.toBeChecked();
  await waitFor(() =>
    expect(previews.at(-1)?.rules?.[0]).toMatchObject({
      history_access: "since_join",
      can_write: true,
    }),
  );
  revoke();
  expect(screen.queryByText("Kroužek", { exact: false })).toBeNull();
  expect(writes).toEqual([]);
});

it.each([
  ["Jen oznámení", "writer", false],
  ["Otevřít diskuzi", "reader", true],
] as const)("limits %s to ordinary readers and contributors", async (name, id, write) => {
  const { previews } = setup();
  const action = await screen.findByRole("button", { name });
  expect(screen.queryByRole("checkbox", { name: /owner/ })).toBeNull();
  const settings = mustExist(document.querySelector<HTMLElement>(".communication-access-settings"));
  settings.scrollIntoView = vi.fn();
  fireEvent.click(action);
  await waitFor(() => expect(settings.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" }));
  await waitFor(() =>
    expect(previews[0]?.rules).toEqual([
      {
        user_id: id,
        can_read: true,
        can_write: write,
        can_pin: false,
        can_moderate: false,
      },
    ]),
  );
});

it("removes elevated rights when withdrawing read access", async () => {
  const { previews } = setup();
  fireEvent.click(await screen.findByRole("checkbox", { name: /moderator/ }));
  fireEvent.click(screen.getByRole("radio", { name: "Bez přístupu" }));
  await waitFor(() =>
    expect(previews[0]?.rules).toEqual([
      {
        user_id: "moderator",
        can_read: false,
        can_write: false,
        can_pin: false,
        can_moderate: false,
      },
    ]),
  );
});

it.each([
  { blocker: "communication_member_unavailable", confirmation_available: false },
  { blocker: "communication_member_unavailable", confirmation_available: true },
  { count: 2 },
  { preview_revision: "" },
  { preview_revision: "invalid" },
])("rejects a blocked or inconsistent permission preview %o", async (plan) => {
  const { previews, writes } = setup(plan);
  await grant();
  await waitFor(() => expect(previews).toHaveLength(1));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(save()).toBeDisabled();
  expect(writes).toEqual([]);
});
