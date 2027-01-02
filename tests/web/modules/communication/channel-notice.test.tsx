import { apiClient } from "@core/api/client";
import "@modules/communication/i18n";
import { ChannelAnnouncement } from "@modules/communication/references/components/ChannelAnnouncement";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

const channelId = "00000000-0000-4000-8000-000000000001";

const notice = (lesson: boolean, sourceId = "source") => (
  <ChannelAnnouncement sourceId={sourceId} lesson={lesson} title="Změna" />
);

async function start(lesson: boolean, override = {}) {
  const commands: Request[] = [];
  const channel = {
    id: channelId,
    team_id: "t",
    name: "Výuka",
    conversation_id: "chat",
    can_write: true,
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/teams")) return Response.json([{ id: "t", name: "1.A" }]);
    if (path.endsWith("/channels"))
      return Response.json([
        channel,
        { ...channel, id: "locked", conversation_id: "b", name: "Zamčeno", can_write: false },
        { ...channel, id: "old", conversation_id: "d", name: "Archiv", archived_at: "2026-09-10" },
      ]);
    commands.push(req.clone());
    if (path.endsWith("/preview"))
      return Response.json({
        preview_revision: "r" + commands.length,
        ...(lesson
          ? {
              recipient_count: 7,
              context: {
                open_target: { resource: "lesson_changes", record_id: "source" },
              },
            }
          : { audiences: { [channelId]: 7 } }),
        ...override,
      });
    return Response.json({});
  });
  const view = mountWorkspace(notice(lesson));
  fireEvent.click(
    screen.getByRole("button", { name: lesson ? "Oznámit uloženou změnu" : "Oznámit v kanálech" }),
  );
  const send = screen.getByRole("button", { name: "Odeslat" });
  expect(send).toBeDisabled();
  if (lesson) await chooseOption(await screen.findByRole("combobox"), /Výuka/);
  else {
    fireEvent.click(await screen.findByRole("checkbox", { name: /Výuka/ }));
    expect(screen.queryByRole("checkbox", { name: /Zamčeno|Archiv/ })).toBeNull();
  }
  return { view, send, commands };
}

it.each([
  true,
  false,
])("confirms only the last preview after channel choices, lesson=%s", async (lesson) => {
  const { send, commands } = await start(lesson);
  await waitFor(() => expect(send).toBeEnabled());
  if (!lesson) {
    fireEvent.click(screen.getByRole("checkbox", { name: /Vyžádat/ }));
    await waitFor(() => expect(commands).toHaveLength(2));
    await waitFor(() => expect(send).toBeEnabled());
  }
  const last = commands.length;
  fireEvent.click(send);
  await waitFor(() => expect(commands.filter((r) => r.url.endsWith("/confirm"))).toHaveLength(1));
  expect(mustExist(commands[last]).url).toContain(
    lesson ? "/lesson-notices/confirm" : "/announcements/confirm",
  );
  expect(await mustExist(commands[last]).json()).toMatchObject({
    expected_revision: "r" + last,
    selection: lesson
      ? { channel_id: channelId, change_id: "source" }
      : { channel_ids: [channelId], assignment_id: "source", require_acknowledgement: true },
  });
});

it.each([
  [false, { audiences: { other: 7 } }],
  [false, { audiences: { [channelId]: 7, extra: 2 } }],
  [true, { preview_revision: "" }],
  [true, { recipient_count: -1 }],
  [true, { context: { open_target: { resource: "lesson_changes", record_id: "other" } } }],
] as const)("blocks a mismatched audience or invalid preview %#", async (lesson, override) => {
  const { send, commands } = await start(lesson, override);
  await screen.findByRole("alert");
  expect(send).toBeDisabled();
  expect(commands).toHaveLength(1);
});

it("discards channels and acknowledgement when the source changes", async () => {
  const { view, send, commands } = await start(false);
  await waitFor(() => expect(send).toBeEnabled());
  view.rerender(notice(false, "second"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(commands).toHaveLength(1);
});
