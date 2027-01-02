import type {
  ChangePreview,
  PublicationIssue,
  VersionDiagnostics,
} from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { TimetableEditor } from "@modules/timetable/planning/editor/views/TimetableEditor";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { planningResult } from "../../fixtures/planning";
import { mustExist } from "../../must-exist";
import { openActions, render } from "../../render";
import { draft, placement } from "./version-fixture";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

const overview = draft();
const clean: VersionDiagnostics = {
  timetable_version_id: overview.version.id,
  revision: overview.revision,
  soft_penalty: 0,
  issues: [],
  publication: { can_publish: true, issues: [] },
};

function blocked(
  resource: PublicationIssue["context"]["resource"],
  reason: PublicationIssue["reason"],
) {
  const issue: PublicationIssue = {
    code: "RESOURCE_CONFLICT",
    message: "Kontrola",
    reason,
    context: {
      resource,
      timetable_version_id: overview.version.id,
      cycle_week_id: "week-b",
      teaching_assignment_ids: ["czech"],
      occurrences: 2,
    },
  };
  return { ...clean, publication: { can_publish: false, issues: [issue] } };
}

async function start(
  initial = clean,
  publish = true,
  source = draft(),
  mode: "review" | "edit" = "review",
) {
  const prepare = vi.fn();
  const selectVersion = vi.fn();
  const edit = vi.fn();
  const writes: Request[] = [];
  let diagnostics = initial;
  let checks = 0;
  let preview: ChangePreview | undefined;
  history.replaceState(null, "", "/app/timetable?view=manage");
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "planner",
      active_role: "admin",
      permissions: [
        "school.manage",
        "rooms.manage",
        "timetable.edit",
        "timetable.read",
        ...(publish ? ["timetable.publish"] : []),
      ],
    } as User,
  });
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      writes.push(request.clone());
      if (url.pathname.endsWith("/clone-command"))
        return Response.json({ ...source.version, id: "copy", teaching_plan_id: "new-plan" });
      if (preview && url.pathname.endsWith("/change-previews")) return Response.json(preview);
      if (preview && url.pathname.endsWith("/apply")) {
        const { command_id } = await request.json();
        return Response.json({
          command_id,
          operation_id: preview.id,
          timetable_version_id: source.version.id,
          entries: preview.after,
          revision: "saved",
        });
      }
      return Response.json({ ...source.version, status: "published" });
    }
    if (url.pathname.endsWith("/diagnostics")) {
      checks++;
      return Response.json(diagnostics);
    }
    if (url.pathname.endsWith("/overview")) return Response.json(source);
    if (url.pathname.endsWith("/time-slots")) return Response.json(source.time_slots);
    if (url.pathname.endsWith("/teaching-assignments"))
      return Response.json(
        source.assignments.map((row) => ({
          ...row,
          id: row.teaching_assignment_id,
          teaching_plan_id: source.plan.id,
          consecutive_periods: 1,
        })),
      );
    return Response.json(planningResult(url) ?? []);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <TimetableEditor
            mode={mode}
            planId={source.plan.id}
            version={source.version}
            onPrepare={prepare}
            onEdit={edit}
            onSelectVersion={selectVersion}
          />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", {
    name: mode === "review" ? "Zkontrolovat znovu" : "Celá obrazovka",
  });
  await waitFor(() => {
    if (mode === "review") expect(checks).toBeGreaterThan(0);
    expect(client.isFetching()).toBe(0);
  });
  return {
    prepare,
    edit,
    selectVersion,
    writes,
    client,
    change: (next: VersionDiagnostics) => {
      diagnostics = next;
    },
    preview: (value: ChangePreview) => {
      preview = value;
    },
    checks: () => checks,
  };
}

const button = (name: string) => screen.getByRole("button", { name });

it("can hide the lesson panel and return to the embedded editor with Escape", async () => {
  const flow = await start(clean, true, draft(), "edit");
  fireEvent.click(button("Celá obrazovka"));
  expect(new URLSearchParams(location.search).get("canvasFocus")).toBe("true");
  fireEvent.click(button("Skrýt panel výuky"));
  expect(button("Zobrazit panel výuky")).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button("Zobrazit panel výuky"));
  expect(button("Skrýt panel výuky")).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(button("Celá obrazovka")).toBeVisible();
  expect(new URLSearchParams(location.search).has("canvasFocus")).toBe(false);
  expect(flow.writes).toEqual([]);
});

it("prevents swapping locked lessons", async () => {
  await start(clean, true, draft([placement("first", { is_locked: true })]), "edit");
  expect(button("Vyměnit hodiny")).toBeDisabled();
});

it("selects and deselects a source and cancels a swap without saving", async () => {
  const flow = await start(
    clean,
    true,
    draft([placement("one"), placement("two", { time_slot_id: "second", room_id: "old" })]),
    "edit",
  );
  fireEvent.click(button("Vyměnit hodiny"));
  const lessons = () => screen.getAllByRole("button", { name: /Vyberte v rozvrhu první hodinu/ });
  expect(lessons()).toHaveLength(2);
  fireEvent.click(mustExist(lessons()[0]));
  fireEvent.click(screen.getByRole("button", { name: /Zrušit výběr první hodiny/ }));
  fireEvent.click(mustExist(lessons()[1]));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(button("Vyměnit hodiny")).toBeEnabled();
  expect(flow.writes).toEqual([]);
});

it.each([
  "ok",
  "stale",
  "wrong-room",
  "wrong-entry",
])("validates the full swap preview before applying (%s)", async (mode) => {
  const a = placement(crypto.randomUUID());
  const b = placement(crypto.randomUUID(), { time_slot_id: "second", room_id: "old" });
  const source = draft([a, b]);
  const flow = await start(clean, true, source, "edit");
  const after = [
    { ...a, time_slot_id: b.time_slot_id, room_id: mode === "wrong-room" ? b.room_id : a.room_id },
    { ...b, time_slot_id: a.time_slot_id, id: mode === "wrong-entry" ? crypto.randomUUID() : b.id },
  ];
  flow.preview({
    id: "swap",
    timetable_version_id: source.version.id,
    revision: mode === "stale" ? "earlier" : source.revision,
    before: source.entries,
    after,
    can_apply: true,
    issues: [],
    unsupported_rules: [],
    expires_at: new Date(Date.now() + 120000).toISOString(),
    affected_student_ids: [],
    affected_teacher_ids: ["t"],
    metric_differences: null,
    soft_penalty_before: 0,
    soft_penalty_after: 0,
  });
  fireEvent.click(button("Vyměnit hodiny"));
  fireEvent.click(
    mustExist(screen.getAllByRole("button", { name: /Vyberte v rozvrhu první hodinu/ })[0]),
  );
  fireEvent.click(screen.getByRole("button", { name: /Vyberte hodinu na výměnu/ }));
  if (mode !== "ok") {
    expect(await screen.findByRole("dialog", { name: "Rozvrh se mezitím změnil" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Potvrdit výměnu" })).toBeNull();
    expect(flow.writes).toHaveLength(1);
    return;
  }
  const save = await screen.findByRole("button", { name: "Potvrdit výměnu" });
  expect(flow.writes).toHaveLength(1);
  const request = await mustExist(flow.writes[0]).json();
  expect(request.expected_revision).toBe(source.revision);
  expect(request.replacements).toEqual([
    {
      teaching_assignment_id: "czech",
      cycle_week_id: "week-a",
      terms: expect.arrayContaining([
        { entry_id: a.id, time_slot_id: "second", room_id: a.room_id, day_of_week: a.day_of_week },
        { entry_id: b.id, time_slot_id: "first", room_id: b.room_id, day_of_week: b.day_of_week },
      ]),
    },
  ]);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.writes).toHaveLength(2);
  expect(flow.writes[1]?.url).toMatch(/change-previews\/swap\/apply$/);
  expect(await flow.writes[1]?.json()).toMatchObject({ expected_revision: source.revision });
});

it("opens the first week of a published schedule on its actual start date", async () => {
  const source = draft();
  source.version.status = "published";
  source.editable = false;
  await start(clean, true, source);
  expect(screen.getByRole("link", { name: "Otevřít první týden platnosti" })).toHaveAttribute(
    "href",
    "/app/timetable?view=schedule&den=2026-09-01",
  );
  expect(screen.queryByRole("button", publishName)).toBeNull();
});

it("opens validity settings instead of publishing an undated draft", async () => {
  const source = draft();
  source.version.valid_from = null;
  await start(blocked("timetable_versions", "validity_start"), true, source);
  expect(screen.queryByRole("button", publishName)).toBeNull();
  fireEvent.click(button("Nastavit platnost"));
  expect(await screen.findByRole("dialog")).toBeVisible();
});

it("locates a collision by entry ID and cycle week without writing", async () => {
  const conflict = blocked("timetable_entries", "room_collision");
  const entry = mustExist(overview.entries[0]);
  mustExist(conflict.publication.issues[0]).context.entry_ids = [entry.id];
  const flow = await start(conflict);
  fireEvent.click(button("Zobrazit hodinu"));
  expect(flow.edit).toHaveBeenCalledOnce();
  const params = new URLSearchParams(location.search);
  expect(params.get("placement")).toBe(entry.id);
  expect(params.get("cycleWeek")).toBe(entry.cycle_week_id);
  expect(params.get("group")).toBe(mustExist(overview.assignments[0]).group_id);
  expect(flow.writes).toEqual([]);
});

it("offers an editable copy for a frozen plan instead of editing the original", async () => {
  const source = draft();
  source.plan_editable = false;
  const flow = await start(blocked("teaching_assignments", "teacher_invalid"), true, source);
  fireEvent.click(button("Vytvořit upravitelnou kopii"));
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(flow.prepare).not.toHaveBeenCalled();
  expect(flow.writes).toEqual([]);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Vytvořit upravitelnou kopii" }),
  );
  await waitFor(() =>
    expect(flow.selectVersion).toHaveBeenCalledWith(
      expect.objectContaining({ id: "copy", teaching_plan_id: "new-plan" }),
    ),
  );
  expect(flow.writes).toHaveLength(1);
  expect(await mustExist(flow.writes[0]).json()).toMatchObject({
    expected_revision: source.revision,
  });
});

it("requires a new check after changing the reviewed version", async () => {
  const flow = await start({ ...clean, revision: "earlier" });
  expect(screen.queryByRole("button", publishName)).toBeNull();
  flow.change(clean);
  fireEvent.click(button("Zkontrolovat znovu"));
  expect(await screen.findByRole("button", publishName)).toBeEnabled();
  expect(flow.writes).toEqual([]);
});

const publishName = { name: "Zveřejnit rozvrh" };
it("rechecks before confirmation and sends one command for the reviewed draft", async () => {
  const flow = await start();
  const count = flow.checks();
  fireEvent.click(screen.getByRole("button", publishName));
  const review = await screen.findByRole("dialog", { name: "Zveřejnit stálý rozvrh" });
  expect(flow.checks()).toBeGreaterThan(count);
  expect(flow.writes).toEqual([]);
  const confirm = within(review).getByRole("button", publishName);
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.writes).toHaveLength(1);
  expect(flow.writes[0]?.url).toContain("/" + overview.version.id + "/publish-command");
  expect(await flow.writes[0]?.json()).toMatchObject({ expected_revision: overview.revision });
});

it.each([
  ["stale", { ...clean, revision: "other" }],
  ["different version", { ...clean, timetable_version_id: "another" }],
  [
    "inconsistent",
    {
      ...blocked("teaching_plans", "cycle_incomplete"),
      publication: {
        ...blocked("teaching_plans", "cycle_incomplete").publication,
        can_publish: true,
      },
    },
  ],
  ["blocked", blocked("teaching_assignment_weeks", "workload_mismatch")],
] as const)("rejects %s diagnostics on the second check", async (_, next) => {
  const flow = await start();
  const count = flow.checks();
  flow.change(next);
  fireEvent.click(screen.getByRole("button", publishName));
  await waitFor(() => {
    expect(flow.checks()).toBeGreaterThan(count);
    expect(flow.client.isFetching()).toBe(0);
    expect(screen.queryByRole("button", publishName)).toBeNull();
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(flow.writes).toEqual([]);
});

it("hands publication off to an authorized planner", async () => {
  await start(clean, false);
  expect(screen.getByText(/Zveřejnění musí potvrdit/)).toBeVisible();
  expect(screen.queryByRole("button", publishName)).toBeNull();
});

it.each([
  ["teaching_plans", "cycle_incomplete", "Týdny výuky", "cycle"],
  ["teaching_plan_calendar_weeks", "calendar_cycle", "Kalendář a výjimky", "calendar"],
  ["teaching_assignments", "teacher_invalid", "Úvazky a počty hodin", "teaching"],
  ["teaching_blocks", "entry_resource", "Souběžná výuka", "blocks"],
  ["group_divisions", "entry_resource", "Třídy a výukové skupiny", "groups"],
  ["teaching_assignment_weeks", "workload_mismatch", "Otevřít ruční sestavení", "versions"],
] as const)("navigates from %s to the affected preparation step", async (resource, reason, name, step) => {
  const flow = await start(blocked(resource, reason));
  expect(screen.queryByRole("button", publishName)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name }));
  expect(flow.prepare.mock.calls).toEqual([
    step === "versions" ? [step] : [step, step === "teaching" ? "czech" : undefined],
  ]);
  expect(flow.writes).toEqual([]);
});

async function inspectLesson(locked = false) {
  const entry = placement(crypto.randomUUID(), { is_locked: locked });
  const source = draft([entry]);
  if (locked) {
    // The PATCH schema validates every identifier in the previous state.
    source.version.id = entry.timetable_version_id = crypto.randomUUID();
    mustExist(source.cycle_weeks[0]).id = entry.cycle_week_id = crypto.randomUUID();
    mustExist(source.assignments[0]).teaching_assignment_id = entry.teaching_assignment_id =
      crypto.randomUUID();
    source.time_slots = source.time_slots.map((slot) => ({ ...slot, id: crypto.randomUUID() }));
    entry.time_slot_id = mustExist(source.time_slots[0]).id;
    entry.room_id = crypto.randomUUID();
  }
  const flow = await start(clean, true, source, "edit");
  fireEvent.click(screen.getByText("ČJ"));
  return { ...flow, entry, source, inspector: within(await screen.findByRole("dialog")) };
}

it("only unlocks the selected locked lesson", async () => {
  const flow = await inspectLesson(true);
  expect(flow.inspector.queryByText("Upravit hodinu")).toBeNull();
  fireEvent.click(flow.inspector.getByText("Odemknout hodinu"));
  await waitFor(() => expect(flow.writes).toHaveLength(1));
  expect(mustExist(flow.writes[0]).url).toContain(flow.entry.id);
  expect(await mustExist(flow.writes[0]).json()).toMatchObject({
    is_locked: false,
    expected_state: {
      id: flow.entry.id,
      is_locked: true,
      room_id: flow.entry.room_id,
      timetable_version_id: flow.source.version.id,
      time_slot_id: flow.entry.time_slot_id,
    },
  });
});

it.each([
  "ok",
  "stale",
  "different-day",
])("checks a single lesson move before applying %s", async (mode) => {
  const flow = await inspectLesson();
  const { entry, source } = flow;
  flow.preview({
    id: "move",
    timetable_version_id: source.version.id,
    revision: mode === "stale" ? "earlier" : source.revision,
    before: [entry],
    after: [{ ...entry, day_of_week: mode === "different-day" ? 2 : 1 }],
    can_apply: true,
    issues: [],
    unsupported_rules: [],
    expires_at: new Date(Date.now() + 120000).toISOString(),
    affected_student_ids: [],
    affected_teacher_ids: ["t"],
    metric_differences: null,
    soft_penalty_before: 0,
    soft_penalty_after: 0,
  });
  fireEvent.click(flow.inspector.getByText("Upravit hodinu"));
  const review = await screen.findByRole("button", { name: "Zkontrolovat změnu" });
  const form = within(mustExist(review.closest('[role="dialog"],dialog')));
  fireEvent.click(form.getByText(/^po$/i));
  fireEvent.click(review);
  await waitFor(() => expect(flow.writes).toHaveLength(1));
  expect(await mustExist(flow.writes[0]).json()).toMatchObject({
    expected_revision: source.revision,
    replacements: [
      {
        teaching_assignment_id: "czech",
        cycle_week_id: "week-a",
        terms: [
          { entry_id: entry.id, day_of_week: 1, room_id: entry.room_id, time_slot_id: "first" },
        ],
      },
    ],
  });
  if (mode !== "ok") {
    await screen.findByRole("dialog", { name: "Rozvrh se mezitím změnil" });
    expect(screen.queryByText("Potvrdit změnu")).toBeNull();
    expect(flow.writes).toHaveLength(1);
    return;
  }
  fireEvent.click(await screen.findByRole("button", { name: "Potvrdit změnu" }));
  await waitFor(() => expect(flow.writes).toHaveLength(2));
  expect(mustExist(flow.writes[1]).url).toMatch(/change-previews\/move\/apply$/);
  expect(await mustExist(flow.writes[1]).json()).toMatchObject({
    expected_revision: source.revision,
  });
});

it("opens draft settings from the action menu without submitting the version", async () => {
  const flow = await start(clean, true, draft(), "edit");
  const panel = openActions(button("Akce návrhu"));
  fireEvent.click(within(panel).getByText("Nastavení návrhu"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toBeVisible();
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.writes).toEqual([]);
});

it("saves the name only on the opened draft without changing its publication state", async () => {
  const source = draft();
  source.version.time_grid_id = crypto.randomUUID();
  source.time_slots = source.time_slots.map((slot) => ({
    ...slot,
    time_grid_id: source.version.time_grid_id,
  }));
  const flow = await start(clean, true, source, "edit");
  fireEvent.click(within(openActions(button("Akce návrhu"))).getByText("Nastavení návrhu"));
  const dialog = within(await screen.findByRole("dialog"));
  const input = dialog.getByDisplayValue(overview.version.name);
  fireEvent.change(input, { target: { value: "Jarní varianta" } });
  fireEvent.click(dialog.getByRole("button", { name: /^Uložit/ }));
  await waitFor(() => expect(flow.writes).toHaveLength(1));
  const req = mustExist(flow.writes[0]);
  expect(req.method).toBe("PATCH");
  expect(new URL(req.url).pathname).toBe(
    "/api/v1/timetable/timetable-versions/" + overview.version.id,
  );
  expect(await req.json()).toEqual({ name: "Jarní varianta" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

async function lessonMenu(locked = false, others: ReturnType<typeof placement>[] = []) {
  const source = draft([placement("selected", { is_locked: locked }), ...others]);
  const flow = await start(clean, true, source, "edit");
  const target = within(
    mustExist(document.querySelector<HTMLElement>('[data-lesson-id="selected"]')),
  ).getByText("ČJ");
  const surface = mustExist(target.closest("[data-context-surface]"));
  const panel = mustExist(surface.querySelector<HTMLElement>("[data-context-menu]"));
  // jsdom has neither layout nor native popover events.
  Object.defineProperty(mustExist(panel.previousElementSibling), "getClientRects", {
    value: () => [new DOMRect(0, 0, 80, 60)],
  });
  const toggle = (newState: string) =>
    fireEvent(panel, Object.assign(new Event("toggle"), { newState }));
  Object.defineProperties(panel, {
    showPopover: { value: () => toggle("open") },
    hidePopover: { value: () => toggle("closed") },
    matches: {
      value: (selector: string) =>
        selector !== ":popover-open" && Element.prototype.matches.call(panel, selector),
    },
  });
  expect(fireEvent.contextMenu(target, { clientX: 10, clientY: 10 })).toBe(false);
  return { ...flow, menu: within(panel) };
}

it("limits the context menu of a locked lesson to inspection", async () => {
  const { menu, writes } = await lessonMenu(true);
  for (const action of ["Přesunout", "Vyměnit", "Upravit hodinu"])
    expect(menu.queryByText(action)).toBeNull();
  fireEvent.click(menu.getByText("Zobrazit hodinu"));
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(writes).toEqual([]);
});

it.each([
  ["Přesunout", "Zrušit přesun"],
  ["Vyměnit", "Zrušit výměnu"],
  ["Upravit hodinu", "Zkontrolovat změnu"],
])("starts %s on the selected lesson and cancels without writing", async (action, next) => {
  const { menu, writes } = await lessonMenu();
  fireEvent.click(menu.getByText(action));
  const controls = await screen.findAllByRole("button", { name: next });
  if (action === "Upravit hodinu") {
    const dialog = screen.getByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  } else {
    fireEvent.click(mustExist(controls[0]));
    await waitFor(() => expect(screen.queryAllByRole("button", { name: next })).toHaveLength(0));
  }
  expect(writes).toEqual([]);
});

it("does not apply a move onto an occupied locked period", async () => {
  const { menu, writes } = await lessonMenu(false, [
    placement("occupied", { is_locked: true, day_of_week: 1 }),
  ]);
  fireEvent.click(menu.getByText("Přesunout"));
  const occupied = mustExist(document.querySelector<HTMLElement>('[data-lesson-id="occupied"]'));
  fireEvent.click(within(occupied).getByText("ČJ"));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Zkontrolovat změnu" })).toBeDisabled();
  expect(writes).toEqual([]);
});

it.each([
  { room_id: "different-room" },
  { time_slot_id: "another-slot" },
  { teaching_assignment_id: "other-subject" },
  { cycle_week_id: "week-b" },
])("requires fresh review if the schedule changed without a revision change %#", async (change) => {
  const source = draft();
  const flow = await start(clean, true, source);
  fireEvent.click(screen.getByRole("button", publishName));
  const dialog = await screen.findByRole("dialog", { name: "Zveřejnit stálý rozvrh" });
  Object.assign(mustExist(source.entries[0]), change);
  fireEvent.click(within(dialog).getByRole("button", publishName));
  const back = await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(flow.writes).toEqual([]);
  const count = flow.checks();
  fireEvent.click(back);
  await waitFor(() => expect(flow.checks()).toBeGreaterThan(count));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  "revoked",
  "relogin",
])("discards open version settings after authorization changes (%s)", async (mode) => {
  const flow = await start(clean, true, draft(), "edit");
  fireEvent.click(within(openActions(button("Akce návrhu"))).getByText("Nastavení návrhu"));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByDisplayValue(overview.version.name), {
    target: { value: "Soukromá změna" },
  });
  const auth = useAuthStore.getState();
  act(() =>
    auth.setSessionUser(
      mode === "relogin" ? auth.user : { ...mustExist(auth.user), permissions: ["timetable.read"] },
    ),
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(flow.writes).toEqual([]);
  if (mode === "relogin") {
    fireEvent.click(within(openActions(button("Akce návrhu"))).getByText("Nastavení návrhu"));
    expect(await screen.findByDisplayValue(overview.version.name)).toBeVisible();
  }
});

it("rejects a consistent overview belonging to another plan during background refresh", async () => {
  const source = draft();
  const flow = await start(clean, true, source, "edit");
  fireEvent.click(within(openActions(button("Akce návrhu"))).getByText("Nastavení návrhu"));
  const dialog = await screen.findByRole("dialog");
  source.plan.id = "other-plan";
  source.version.teaching_plan_id = source.plan.id;
  await act(async () => {
    await flow.client.invalidateQueries({
      predicate: (query) => query.queryKey.includes("version-overview"),
    });
  });
  expect(await screen.findByText(/Podklady se změnily/)).toBeVisible();
  expect(dialog).not.toBeInTheDocument();
  expect(flow.writes).toEqual([]);
});
