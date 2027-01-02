import type { TeamRead, TeamSyncPreview } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import { IdentityAction } from "@modules/communication/teams/components/IdentityAction";
import { TeamMembers } from "@modules/communication/teams/components/TeamMembers";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

vi.mock("@core/records/hooks/useRecordOptions", () => ({
  useRecordOptions: () => ({ rows: [] }),
}));
vi.mock("@core/auth/hooks/usePermissions", () => ({
  usePermissions: () => (permission: string) => permission === "communication.use",
}));

const base = apiClient.getConfig().baseUrl;
const endpoint = "/api/v1/communication/teams/course";
const team: TeamRead = {
  id: "course",
  name: "Fyzika",
  revision: "a".repeat(64),
  kind: "teaching",
  can_manage: true,
  group_id: "g",
  school_year_id: "year",
  subject_id: "s",
  context_date: "2026-10-12",
  created_at: "2026-09-01T10:00:00Z",
  created_by: "owner",
  my_role: "owner",
};
const channel = {
  team_id: team.id,
  id: "tasks",
  conversation_id: "chat",
  name: "Domácí úkoly",
  created_at: team.created_at,
  created_by: team.created_by,
  revision: "b".repeat(64),
  position: 2,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: base });
});

function setup(mode: "team" | "channel" | "sync", overrides: Partial<TeamSyncPreview> = {}) {
  const commands: unknown[] = [];
  let preview: TeamSyncPreview | undefined;
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname === "/api/v1/school/recipient-directory") {
      return Response.json([
        {
          id: "new",
          name: "Jan Malý",
          purpose: "communication",
          identity_type: "account",
          is_active: true,
        },
      ]);
    }
    if (url.pathname === endpoint + "/members") {
      return Response.json(
        ["Eva", "Tomáš"].map((name) => ({
          name,
          user_id: name,
          handle: name,
          role: "member",
          joined_at: team.created_at,
        })),
      );
    }
    if (url.pathname === endpoint + "/sync-preview") {
      preview = {
        team_id: team.id,
        on_date: mustExist(url.searchParams.get("on_date")),
        history_access: "all",
        add_user_ids: ["new"],
        remove_user_ids: [],
        channel_count: 1,
        can_apply: true,
        inactive_student_ids: [],
        legacy_candidates_to_remove: ["Eva"],
        legacy_member_candidates: ["Eva", "Tomáš"],
        preserved_manual_user_ids: ["Eva", "Tomáš"],
        preview_revision: "c".repeat(64),
        ...overrides,
      };
      return Response.json(preview);
    }
    commands.push({ path: url.pathname, method: req.method, body: await req.json() });
    return Response.json(mode === "sync" ? preview : mode === "team" ? team : channel);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        {mode === "sync" ? (
          <TeamMembers team={team} />
        ) : (
          <IdentityAction team={team} channel={mode === "channel" ? channel : undefined} />
        )}
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { commands, date: () => preview?.on_date };
}

it.each(["team", "channel"] as const)("saves %s metadata with its own revision", async (mode) => {
  const { commands } = setup(mode);
  const isChannel = mode === "channel";
  fireEvent.click(screen.getByRole("button", { name: /Upravit/ }));
  const name = screen.getByDisplayValue(isChannel ? channel.name : team.name);
  const save = screen.getByRole("button", { name: /Uložit/ });
  expect(save).toBeDisabled();
  fireEvent.change(name, { target: { value: "  Cvičení  " } });
  fireEvent.change(screen.getByLabelText("Popis"), { target: { value: "  Pokusy " } });
  if (isChannel) {
    const order = screen.getByLabelText(/Pořadí v týmu/);
    fireEvent.change(order, { target: { value: "-1" } });
    expect(save).toBeDisabled();
    fireEvent.change(order, { target: { value: "4" } });
    fireEvent.click(screen.getByLabelText(/Archivovat kanál/));
  }
  fireEvent.click(save);
  await waitFor(() =>
    expect(commands).toEqual([
      {
        path: endpoint + (isChannel ? "/channels/tasks/identity" : "/identity"),
        method: "PUT",
        body: {
          name: "Cvičení",
          description: "Pokusy",
          command_id: expect.any(String),
          ...(isChannel
            ? { expected_revision: channel.revision, position: 4, archived: true }
            : { expected_revision: team.revision, avatar_action: "keep", image_base64: null }),
        },
      },
    ]),
  );
});

async function openSync() {
  fireEvent.click(await screen.findByRole("radio", { name: "Podle výuky" }));
}

it("renews consent after a manual selection and preserves unselected memberships", async () => {
  const { commands, date } = setup("sync");
  await openSync();
  expect(await screen.findByText("Jan Malý")).toBeVisible();
  const consent = screen.getByRole("checkbox", { name: /Potvrzuji změny členství/ });
  const submit = screen.getByRole("button", { name: "Aktualizovat žáky" });
  fireEvent.click(consent);
  expect(submit).toBeEnabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /Eva/ }));
  expect(consent).not.toBeChecked();
  expect(submit).toBeDisabled();
  fireEvent.click(consent);
  fireEvent.click(submit);
  await waitFor(() =>
    expect(commands).toEqual([
      {
        method: "POST",
        path: endpoint + "/sync",
        body: {
          command_id: expect.any(String),
          on_date: date(),
          expected_preview_revision: "c".repeat(64),
          history_access: "all",
          adopt_user_ids: ["Eva"],
        },
      },
    ]),
  );
});

it.each([
  { team_id: "another" },
  { on_date: "2001-01-01" },
  { preview_revision: "" },
  { preview_revision: "bad" },
  { history_access: "since_join" as const },
  { can_apply: false },
])("blocks invalid roster preview %o", async (plan) => {
  const { commands } = setup("sync", plan);
  await openSync();
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Aktualizovat žáky" })).toBeNull();
  expect(commands).toEqual([]);
});
