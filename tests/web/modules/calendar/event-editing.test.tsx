import type { EventRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { EventDetails } from "@modules/calendar/events/components/EventDetails";
import { EventForm } from "@modules/calendar/events/components/EventForm";
import { EventSeries } from "@modules/calendar/events/components/EventSeries";
import "@modules/calendar/i18n";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const base = apiClient.getConfig().baseUrl;
const event: EventRead = {
  id: "outing",
  title: "Výlet",
  revision: "event-r",
  status: "active",
  starts_at: "2099-06-01T10:00:00Z",
  ends_at: "2099-06-01T12:00:00Z",
  all_day: false,
  location: null,
  description: null,
  organizer_id: "teacher",
  created_at: "2026-09-10T12:00:00Z",
  updated_at: "2026-09-10T12:00:00Z",
  target_group_ids: ["a"],
  timezone: "Europe/Prague",
};

const series = {
  id: "weekly",
  event_id: event.id,
  status: "active",
  revision: "s1",
  starts_at: event.starts_at,
  ends_at: event.ends_at,
  repeat_count: 3,
  excluded_dates: ["2099-06-15"],
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: base });
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});

const occurrence = {
  id: "day",
  event_id: event.id,
  starts_at: "2099-06-02T10:00:00Z",
  ends_at: "2099-06-02T12:00:00Z",
  revision: "a".repeat(64),
  status: "scheduled",
};

function setup(change = {}, dates = [occurrence]) {
  const writes: Request[] = [];
  const previews: Request[] = [];
  useAuthStore.getState().setSessionUser({
    id: "teacher",
    active_role: "teacher",
    permissions: ["calendar.write"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/audience-preview")) {
      previews.push(req.clone());
      return Response.json({
        event_revision: event.revision,
        audience_revision: "audience-" + previews.length,
        recipient_ids: ["p"],
        added_recipient_ids: [],
        removed_recipient_ids: [],
      });
    }
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (path.endsWith("/occurrences")) return Response.json(dates);
    if (path.endsWith("/series")) return Response.json([series]);
    if (path.endsWith("/series/weekly")) return Response.json({ ...series, ...change });
    return Response.json([
      { group_id: "a", group_name: "1.A" },
      { group_id: "b", group_name: "2.B" },
    ]);
  });
  return { writes, previews };
}

async function editSeries(cancel = false) {
  const view = mountWorkspace(<EventSeries editable event={event} />);
  fireEvent.click(
    await screen.findByRole("button", { name: cancel ? "Zrušit opakování" : "Upravit opakování" }),
  );
  return view;
}

it("drops excluded weeks outside a shortened series and requires a reason", async () => {
  const { writes } = setup();
  await editSeries();
  const count = await screen.findByRole("spinbutton");
  const save = screen.getByRole("button", { name: "Uložit" });
  expect(save).toBeDisabled();
  expect(screen.getAllByRole("checkbox")[2]).toBeChecked();
  fireEvent.change(screen.getByRole("textbox", { name: /Důvod změny/ }), {
    target: { value: "  Kratší kurz " },
  });
  fireEvent.change(count, { target: { value: "53" } });
  expect(save).toBeDisabled();
  fireEvent.change(count, { target: { value: "2" } });
  fireEvent.click(mustExist(screen.getAllByRole("checkbox")[1]));
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("PATCH");
  expect(mustExist(writes[0]).url).toMatch(/events\/outing\/series\/weekly$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    repeat_count: 2,
    excluded_dates: ["2099-06-08"],
    reason: "Kratší kurz",
    expected_revision: "s1",
  });
});

it("cancels the reviewed series without resending the interval", async () => {
  const { writes } = setup();
  await editSeries(true);
  fireEvent.change(await screen.findByRole("textbox", { name: /Důvod změny/ }), {
    target: { value: "Konec" },
  });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Zrušit opakování" }),
  );
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/events\/outing\/series\/weekly\/cancel$/);
  expect(await mustExist(writes[0]).json()).toEqual({
    expected_revision: "s1",
    reason: "Konec",
    command_id: expect.any(String),
  });
});

it.each([
  { id: "other" },
  { event_id: "another" },
  { status: "cancelled" },
])("blocks a stale series detail %o", async (change) => {
  setup(change);
  await editSeries();
  await screen.findByText(/Událost se mezitím změnila/);
  expect(screen.queryByRole("spinbutton")).toBeNull();
});

it("previews the revised day before applying the new audience revision", async () => {
  const { previews, writes } = setup();
  const saved = vi.fn();
  mountWorkspace(<EventForm event={event} onSaved={saved} onClose={vi.fn()} />);
  await screen.findByText("Příjemci");
  fireEvent.click(screen.getByRole("checkbox", { name: "Celý den" }));
  await waitFor(() => expect(previews).toHaveLength(2));
  await screen.findByText("Příjemci");
  fireEvent.click(screen.getByRole("button", { name: "Uložit změny události" }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith("2099-06-01"));
  const body = await mustExist(writes[0]).json();
  expect(body).toMatchObject({
    all_day: true,
    audience_revision: "audience-2",
    expected_revision: event.revision,
    target_group_ids: ["a"],
  });
  expect(await mustExist(previews[1]).json()).toMatchObject({
    starts_at: body.starts_at,
    target_group_ids: ["a"],
  });
});

it("discards the open series editor when edit access is withdrawn", async () => {
  const { writes } = setup();
  const view = await editSeries();
  await screen.findByRole("spinbutton");
  view.rerender(<EventSeries editable={false} event={event} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  view.rerender(<EventSeries editable event={event} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(writes).toEqual([]);
});

it.each([
  false,
  true,
])("creates only for the selected group with publication=%s", async (publish) => {
  const { writes, previews } = setup();
  const saved = vi.fn();
  mountWorkspace(<EventForm initialDay="2099-06-01" onSaved={saved} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole("textbox", { name: /^Název/ }), { target: { value: "Výlet" } });
  const visibility = screen.getByRole("checkbox", { name: "Zveřejnit po uložení" });
  if (!publish) fireEvent.click(visibility);
  const save = screen.getByRole("button", {
    name: publish ? "Zveřejnit událost" : "Uložit koncept",
  });
  expect(save).toBeDisabled();
  fireEvent.click(await screen.findByRole("checkbox", { name: "2.B" }));
  fireEvent.click(save);
  await waitFor(() => expect(saved).toHaveBeenCalledWith("2099-06-01"));
  expect(writes).toHaveLength(1);
  expect(previews).toEqual([]);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    title: "Výlet",
    target_group_ids: ["b"],
    publish,
    all_day: true,
  });
});

it("allows cancellation but no new dates on a cancelled event", async () => {
  setup();
  mountWorkspace(<EventSeries editable event={{ ...event, status: "cancelled" }} />);
  await screen.findByRole("button", { name: "Zrušit opakování" });
  expect(screen.queryByRole("button", { name: /Přidat opakování|Upravit opakování/ })).toBeNull();
});

function details(dates = [occurrence]) {
  const { writes } = setup({}, dates);
  const panel = (item: EventRead) => (
    <EventDetails event={item} onClose={vi.fn()} onEdit={vi.fn()} />
  );
  const view = mountWorkspace(panel(event));
  fireEvent.click(screen.getByText("Jednotlivé termíny"));
  return { writes, change: (item: EventRead) => view.rerender(panel(item)) };
}

async function editDate() {
  fireEvent.click(await screen.findByRole("button", { name: "Upravit tento termín" }));
  return screen.findByRole("textbox", { name: /Důvod změny termínu/ });
}

it("cancels only the chosen occurrence and submits its own revision", async () => {
  const { writes } = details();
  const reason = await editDate();
  const save = screen.getByRole("button", { name: "Uložit" });
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "Zrušeno" }));
  fireEvent.change(reason, { target: { value: "  Změna programu  " } });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("PATCH");
  expect(mustExist(writes[0]).url).toMatch(/events\/outing\/occurrences\/day$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: occurrence.revision,
    reason: "Změna programu",
    status: "cancelled",
  });
});

it("offers editing only for future scheduled dates of the selected event", async () => {
  details([
    occurrence,
    { ...occurrence, event_id: "other", id: "foreign" },
    { ...occurrence, status: "cancelled", id: "cancelled" },
    {
      ...occurrence,
      id: "past",
      starts_at: "2020-06-02T10:00:00Z",
      ends_at: "2020-06-02T12:00:00Z",
    },
  ]);
  expect(await screen.findByText("Zrušeno")).toBeVisible();
  const actions = await screen.findAllByRole("button", { name: "Upravit tento termín" });
  expect(actions).toHaveLength(1);
});

it.each([
  { id: "other" },
  { status: "cancelled" as const },
])("drops the open occurrence editor when the event changes %j", async (change) => {
  const page = details();
  fireEvent.change(await editDate(), { target: { value: "Jen pro výlet" } });
  page.change({ ...event, ...change });
  expect(screen.queryByDisplayValue("Jen pro výlet")).toBeNull();
  expect(page.writes).toHaveLength(0);
});

it("does not restore the occurrence draft after revoking and restoring edit access", async () => {
  const page = details();
  fireEvent.change(await editDate(), { target: { value: "Soukromý důvod" } });
  const staff = mustExist(useAuthStore.getState().user);
  act(() => useAuthStore.getState().setUser({ ...staff, permissions: ["calendar.read"] }));
  expect(screen.queryByDisplayValue("Soukromý důvod")).toBeNull();
  act(() => useAuthStore.getState().setUser(staff));
  expect(screen.queryByDisplayValue("Soukromý důvod")).toBeNull();
  expect(page.writes).toHaveLength(0);
});
