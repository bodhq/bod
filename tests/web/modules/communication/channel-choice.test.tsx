import type { ChannelRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/communication/i18n";
import { ChannelChoice, ChannelLink } from "@modules/communication/teams/components/ChannelChoice";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { chooseOption } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const team = { id: "team", group_id: "g", subject_id: "cs", name: "Čeština" };
const channel: ChannelRead = {
  id: "write",
  team_id: team.id,
  name: "Dotazy",
  conversation_id: "a&b",
  created_at: "2026-09-01T10:00:00Z",
  created_by: "teacher",
  can_read: true,
  can_write: true,
  can_manage: false,
};
const read = {
  ...channel,
  id: "read",
  name: "Oznámení",
  conversation_id: "info",
  can_write: false,
};

function setup(allowed = true) {
  useAuthStore.setState({
    user: {
      id: "teacher",
      active_role: "teacher",
      permissions: allowed ? ["communication.use"] : [],
    } as User,
  });
  const requests = vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/teams"))
      return Response.json([
        team,
        { ...team, id: "archived", archived_at: "2026-09-01", name: "Archiv" },
        { ...team, id: "other", group_id: "b", name: "Jiná skupina" },
      ]);
    if (path.endsWith("/team/channels"))
      return Response.json([
        channel,
        read,
        { ...channel, id: "hidden", name: "Tajné", can_read: false, conversation_id: "hidden" },
      ]);
    return Response.json([]);
  });
  vi.stubGlobal("fetch", requests);
  return { requests, onChange: vi.fn() };
}

it("does not fetch teams when communication is unavailable", () => {
  const { requests, onChange } = setup(false);
  mountWorkspace(<ChannelChoice value={null} onChange={onChange} />);
  expect(screen.getByText(/potřebujete přístup ke komunikaci/)).toBeVisible();
  expect(requests).not.toHaveBeenCalled();
});

it("limits writable recipients to matching active teams and clears an obsolete selection", async () => {
  const { onChange } = setup();
  const view = mountWorkspace(<ChannelChoice groupIds={["g"]} value={null} onChange={onChange} />);
  await chooseOption(await screen.findByRole("combobox", { name: "Tým" }), team.name);
  const control = await screen.findByRole("combobox", { name: "Kanál" });
  fireEvent.keyDown(control, { key: "ArrowDown" });
  await screen.findByRole("option", { name: "Dotazy" });
  expect(screen.queryByRole("option", { name: /Oznámení|Tajné/ })).toBeNull();
  fireEvent.keyDown(control, { key: "Escape" });
  await chooseOption(control, "Dotazy");
  expect(onChange).toHaveBeenLastCalledWith(channel);
  view.rerender(<ChannelChoice value={channel} subjectId="math" onChange={onChange} />);
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
  expect(screen.getByText(/Nemáte dostupný odpovídající tým/)).toBeVisible();
});

it("drops a read-only channel when switching from reading to posting", async () => {
  const { onChange } = setup();
  const view = mountWorkspace(<ChannelChoice writable={false} value={read} onChange={onChange} />);
  await screen.findByRole("combobox", { name: "Kanál" });
  expect(onChange).not.toHaveBeenCalled();
  view.rerender(<ChannelChoice value={read} onChange={onChange} />);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));
});

it("links only readable channels and preserves the exact conversation id", async () => {
  setup();
  const view = mountWorkspace(<ChannelLink id="write" />);
  const link = await screen.findByRole("link", { name: "Otevřít kanál Dotazy" });
  expect(link).toHaveAttribute(
    "href",
    "/app/communication?pane=teams&team=team&conversation=a%26b",
  );
  view.rerender(<ChannelLink id="hidden" />);
  await screen.findByText("Tento kanál už není dostupný.");
  expect(screen.queryByRole("link")).toBeNull();
});
