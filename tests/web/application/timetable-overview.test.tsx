import type { VersionOverview } from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { OverviewApiProvider } from "@application/overview/api";
import { SchoolWeek } from "@application/overview/components/SchoolWeek";
import { TeacherDay } from "@application/overview/components/TeacherDay";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { addDays, schoolInstant, today } from "@core/time/school";
import { ModuleLayout } from "@core/ui/layout/Page";
import * as classbook from "@modules/classbook/public";
import * as school from "@modules/school/public";
import "@modules/timetable/i18n";
import { TimetableEditor } from "@modules/timetable/planning/editor/views/TimetableEditor";
import { CopyPublishedVersion } from "@modules/timetable/planning/versions/components/CopyPublishedVersion";
import { useTeachingPlanData } from "@modules/timetable/preparation/teaching-loads/hooks/useTeachingPlanData";
import * as timetable from "@modules/timetable/public";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../fixtures/catalog";
import { mustExist } from "../must-exist";
import { chooseOption, openActions, render } from "../render";

vi.mock("@core/ui/overlays/ConfirmProvider", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@core/hooks/useQueryValue", async () => {
  const { useState } = await import("react");
  return { useQueryValue: (_key: string, fallback = "") => useState(fallback) };
});
vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  useRouter: () => ({ push: vi.fn() }),
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const version = {
  id: id(1),
  teaching_plan_id: id(2),
  time_grid_id: id(3),
  name: "Pracovní varianta",
  status: "draft",
  valid_from: "2026-09-01",
  valid_to: "2027-09-01",
};
const entry = {
  id: id(4),
  timetable_version_id: version.id,
  teaching_assignment_id: id(5),
  cycle_week_id: id(6),
  day_of_week: 1,
  time_slot_id: id(7),
  room_id: id(8),
  is_locked: false,
};

function overview(editable = true): VersionOverview {
  return {
    version: { ...version, status: editable ? "draft" : "published" },
    plan: { id: version.teaching_plan_id, name: "Plán", frozen_at: null },
    editable,
    plan_editable: true,
    assignments: [
      {
        teaching_assignment_id: id(5),
        group_id: id(9),
        group_name: "1.A",
        subject_id: id(10),
        subject_code: "MAT",
        subject_name: "Matematika",
        teacher_id: id(11),
        teacher_name: "Jan Novák",
        required_room_type_code: null,
      },
    ],
    cycle_weeks: [
      {
        id: id(6),
        teaching_plan_id: version.teaching_plan_id,
        position: 1,
        code: "A",
        name: "První týden",
      },
    ],
    time_slots: [
      { id: id(7), time_grid_id: id(3), position: 1, start_time: "08:00:00", end_time: "08:45:00" },
    ],
    entries: [{ ...entry, room_code: "101", room_name: "Učebna matematiky" }],
    workloads: [
      {
        teaching_assignment_id: id(5),
        cycle_week_id: id(6),
        required_periods: 2,
        scheduled_periods: 3,
        remaining_periods: -1,
      },
    ],
  } as VersionOverview;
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
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ModuleLayout title="Rozvrh">{children}</ModuleLayout>
      </RecordCatalogProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: id(11), active_role: "scheduler", permissions: ["timetable.edit"] } as User,
  });
  HTMLElement.prototype.hidePopover = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: "" });
  useAuthStore.setState({ user: null });
});

it("names today's subjects and groups for a teacher without school or account management", async () => {
  useAuthStore.setState({
    user: {
      id: id(11),
      active_role: "teacher",
      permissions: ["timetable.read", "classbook.read", "classbook.write"],
    } as User,
  });
  const paths: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      paths.push(path);
      if (path.endsWith("/my-lessons")) return Response.json([]);
      if (path.endsWith("/extra-lessons")) return Response.json([]);
      if (path.endsWith("/schedule"))
        return Response.json([
          {
            timetable_entry_id: entry.id,
            scheduled_date: today(),
            group_id: id(9),
            group_name: "1.A",
            subject_id: id(10),
            subject_name: "Matematika",
            teacher_id: id(11),
            teacher_name: "Jan Novák",
            room_id: null,
            starts_at: schoolInstant(`${today()}T08:00`),
            ends_at: schoolInstant(`${today()}T08:45`),
          },
        ]);
      throw new Error(`Unexpected directory request: ${path}`);
    }),
  );
  render(
    <OverviewApiProvider value={{ school, timetable, classbook }}>
      <TeacherDay display={{ day: true, records: true }} />
    </OverviewApiProvider>,
    { wrapper },
  );
  expect(await screen.findByText("Matematika")).toBeVisible();
  expect(screen.getByText("1.A")).toBeVisible();
  expect(screen.queryByText("Výuka podle rozvrhu")).not.toBeInTheDocument();
  expect(paths.sort()).toEqual([
    "/api/v1/classbook/my-lessons",
    "/api/v1/timetable/extra-lessons",
    "/api/v1/timetable/schedule",
  ]);
});

it("loads one variant with named teachers and authoritative workload counts using only timetable.edit", async () => {
  const paths: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      paths.push(path);
      if (path.endsWith("/overview")) return Response.json(overview());
      if (path.endsWith("/teaching-assignments"))
        return Response.json([{ id: id(5), consecutive_periods: 1 }]);
      if (
        path.endsWith("/planning-priorities") ||
        path.endsWith("/teaching-blocks") ||
        path.endsWith("/teaching-block-members")
      )
        return Response.json([]);
      throw new Error(`Unexpected global collection request: ${path}`);
    }),
  );
  render(<TimetableEditor planId={version.teaching_plan_id} version={version} />, { wrapper });
  expect(await screen.findByRole("table", { name: "Sestavení rozvrhu" })).toBeVisible();
  await chooseOption(screen.getByRole("combobox", { name: "Zobrazit vyučujícího" }), "Jan Novák");
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit i umístěnou výuku" }));
  expect(screen.getByText("Umístěno 3 z 2")).toBeVisible();
  expect(screen.getByText("Prověřit hodiny navíc (1)")).toBeVisible();
  expect(screen.getByText("Hodiny navíc: 1")).toBeVisible();
  expect(new Set(paths)).toEqual(
    new Set([
      `/api/v1/timetable/timetable-versions/${version.id}/overview`,
      "/api/v1/timetable/teaching-assignments",
      "/api/v1/timetable/teaching-blocks",
      "/api/v1/timetable/teaching-block-members",
      `/api/v1/timetable/timetable-versions/${version.id}/planning-priorities`,
    ]),
  );
});

it("keeps read-model room labels out of the expected state when editing an existing entry", async () => {
  const data = overview();
  let body: Record<string, unknown> | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/overview")) return Response.json(data);
      if (path.endsWith("/teaching-assignments"))
        return Response.json([{ id: id(5), consecutive_periods: 1 }]);
      if (
        path.endsWith("/planning-priorities") ||
        path.endsWith("/teaching-blocks") ||
        path.endsWith("/teaching-block-members")
      )
        return Response.json([]);
      if (request.method === "PATCH" && path.endsWith(`/timetable-entries/${entry.id}`)) {
        body = await request.json();
        const state = body?.expected_state as Record<string, unknown>;
        if (Object.keys(state).some((key) => !Object.hasOwn(entry, key)))
          return Response.json(
            { error: { message: "Unexpected snapshot field" } },
            { status: 422 },
          );
        data.entries[0] = {
          ...data.entries[0],
          is_locked: true,
        } as VersionOverview["entries"][number];
        return Response.json({ ...entry, is_locked: true });
      }
      throw new Error(`Unexpected request: ${request.method} ${path}`);
    }),
  );
  render(<TimetableEditor planId={version.teaching_plan_id} version={version} />, { wrapper });
  const table = await screen.findByRole("table", { name: "Sestavení rozvrhu" });
  const lesson = within(table).getByRole("button", { name: /Matematika/ });
  expect(lesson).toHaveTextContent("101");
  fireEvent.click(lesson);
  const dialog = screen.getByRole("dialog");
  const menu = openActions(within(dialog).getByRole("button", { name: "Akce: Matematika" }));
  fireEvent.click(within(menu).getByRole("button", { name: "Zamknout hodinu", hidden: true }));
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Odemknout hodinu" })).toBeVisible(),
  );
  expect(body?.expected_state).toEqual(entry);
  expect(body?.is_locked).toBe(true);
});

it("honors the server's read-only state even when the parent still holds a draft", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) =>
      new URL(request.url).pathname.endsWith("/teaching-assignments")
        ? Response.json([{ id: id(5), consecutive_periods: 1 }])
        : Response.json(overview(false)),
    ),
  );
  render(<TimetableEditor planId={version.teaching_plan_id} version={version} />, { wrapper });
  await screen.findByRole("table", { name: "Sestavení rozvrhu" });
  expect(screen.queryByRole("button", { name: /Umístit:/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nastavení návrhu" })).not.toBeInTheDocument();
  expect(screen.getByText("Pouze ke čtení")).toBeVisible();
});

it("shows a failed overview and retries it without falling back to global collections", async () => {
  let attempts = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname.endsWith("/teaching-assignments"))
        return Response.json([{ id: id(5), consecutive_periods: 1 }]);
      expect(new URL(request.url).pathname).toBe(
        `/api/v1/timetable/timetable-versions/${version.id}/overview`,
      );
      attempts++;
      return attempts === 1
        ? Response.json({ error: { message: "Přehled je nedostupný" } }, { status: 503 })
        : Response.json(overview(false));
    }),
  );
  render(<TimetableEditor planId={version.teaching_plan_id} version={version} />, { wrapper });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Vnitřní chyba serveru.");
  expect(alert).not.toHaveTextContent("Přehled je nedostupný");
  fireEvent.click(screen.getByRole("button", { name: "Zkusit znovu" }));
  expect(await screen.findByRole("table", { name: "Sestavení rozvrhu" })).toBeVisible();
  expect(attempts).toBe(2);
});

it("prepares a plan before any variant exists and scopes catalog requests to that plan", async () => {
  const urls: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      urls.push(url);
      if (url.pathname.endsWith("/teaching-assignments"))
        return Response.json([{ id: id(5), teaching_plan_id: version.teaching_plan_id }]);
      if (url.pathname.endsWith("/teaching-cycle-weeks"))
        return Response.json([{ id: id(6), teaching_plan_id: version.teaching_plan_id }]);
      if (url.pathname.endsWith("/teaching-assignment-weeks"))
        return Response.json([
          { teaching_assignment_id: id(5), cycle_week_id: id(6), periods: 2 },
          { teaching_assignment_id: id(99), cycle_week_id: id(98), periods: 5 },
        ]);
      throw new Error(`Unexpected variant request: ${url.pathname}`);
    }),
  );
  const { result } = renderHook(() => useTeachingPlanData(version.teaching_plan_id), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.error).toBeUndefined();
  expect(result.current.loads).toEqual([
    { teaching_assignment_id: id(5), cycle_week_id: id(6), periods: 2 },
  ]);
  expect(urls).toHaveLength(3);
  for (const url of urls.filter((url) => !url.pathname.endsWith("/teaching-assignment-weeks"))) {
    expect(url.searchParams.get("teaching_plan_id")).toBe(version.teaching_plan_id);
  }
});

function weekView(substitute: boolean, empty = false) {
  useAuthStore.setState({
    user: {
      id: id(11),
      active_role: "scheduler",
      permissions: ["timetable.read", substitute ? "timetable.substitute" : "timetable.edit"],
    } as User,
  });
  const lesson = (day: number) => {
    const date = addDays(today(), day);
    return {
      scheduled_date: date,
      timetable_entry_id: entry.id,
      group_name: "1.A",
      group_id: id(9),
      teacher_name: "Jan Novák",
      subject_name: "Matematika",
      unresolved_reasons: ["room"],
      starts_at: schoolInstant(date + "T08:00"),
      ends_at: schoolInstant(date + "T08:45"),
    };
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    if (empty) return Response.json([]);
    const path = new URL(req.url).pathname;
    if (path.endsWith("/schedule"))
      return Response.json([
        { ...lesson(0), change_type: "cancelled" },
        { ...lesson(1), change_type: "modified" },
      ]);
    if (path.endsWith("/extra-lessons"))
      return Response.json([
        { ...lesson(1), id: "removed", status: "cancelled" },
        { ...lesson(2), id: "new", status: "published", subject_name: "Seminář" },
      ]);
    throw new Error(path);
  });
  render(
    <OverviewApiProvider value={{ school, timetable, classbook }}>
      <SchoolWeek />
    </OverviewApiProvider>,
    { wrapper },
  );
}

it("skips cancellations, routes each unresolved lesson to its own day and wraps review", async () => {
  weekView(true);
  await screen.findByText("Se změnou: 1");
  expect(screen.getByText("Zrušeno: 1")).toBeVisible();
  expect(screen.getByText("K dořešení: 1")).toBeVisible();
  const tomorrow = addDays(today(), 1);
  const target = () =>
    new URL(mustExist(screen.getByText("Matematika").closest("a")).href).searchParams;
  expect(target().get("focusLesson")).toBe(entry.id + ":" + tomorrow);
  expect(target().get("changesFrom")).toBe(tomorrow);
  const jump = () => fireEvent.click(screen.getByRole("button", { name: /Další hodiny/ }));
  jump();
  expect(screen.getByText("Navíc: 1")).toBeVisible();
  const extra = new URL(mustExist(screen.getByText("Seminář").closest("a")).href).searchParams;
  expect(extra.get("den")).toBe(addDays(today(), 2));
  expect(extra.get("scheduleFor")).toBe("group:" + id(9));
  expect(extra.has("focusLesson")).toBe(false);
  jump();
  expect(target().get("changesFrom")).toBe(tomorrow);
});

it("shows counts without substitution actions to a schedule editor", async () => {
  weekView(false);
  await screen.findByText("K dořešení: 1");
  expect(screen.queryByText("Suplování")).toBeNull();
  expect(screen.queryByText("Jan Novák")).toBeNull();
  expect(screen.queryByRole("button", { name: /Další hodiny/ })).toBeNull();
});

it("distinguishes an empty week from a week containing cancelled lessons", async () => {
  weekView(true, true);
  expect(await screen.findByText(/Na příštích sedm dní/)).toBeVisible();
  expect(screen.queryByRole("radiogroup")).toBeNull();
});

const published = { ...version, status: "published" };
const copy = { ...version, id: id(21), teaching_plan_id: id(22), name: "Nový rozvrh" };
const cloneLabel = "Vytvořit upravitelnou kopii";

function cloneServer(result = copy, source = published) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json(result, { status: 201 });
    }
    if (path.endsWith("/overview"))
      return Response.json({ ...overview(false), revision: "a".repeat(64), version: source });
    return Response.json(
      path.endsWith("/teaching-assignments") ? [{ id: id(5), consecutive_periods: 1 }] : [],
    );
  });
  return writes;
}

async function confirmCopy() {
  fireEvent.click(await screen.findByRole("button", { name: /Vytvořit upravitelnou kopii/ }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByDisplayValue("Pracovní varianta, kopie"), {
    target: { value: copy.name },
  });
  fireEvent.click(dialog.getByRole("button", { name: cloneLabel }));
}

it("selects only the new draft after copying the published version from the editor", async () => {
  const writes = cloneServer();
  const select = vi.fn();
  render(
    <TimetableEditor
      planId={version.teaching_plan_id}
      version={published}
      onSelectVersion={select}
    />,
    { wrapper },
  );
  await confirmCopy();
  await waitFor(() => expect(select).toHaveBeenCalledWith(copy));
  expect(writes).toHaveLength(1);
  expect(new URL(mustExist(writes[0]).url).pathname).toBe(
    `/api/v1/timetable/timetable-versions/${version.id}/clone-command`,
  );
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: "a".repeat(64),
    name: copy.name,
    plan_name: "Pracovní varianta, nový plán",
    command_id: expect.any(String),
  });
});

it.each([
  { id: version.id },
  { teaching_plan_id: version.teaching_plan_id },
  { status: "published" },
])("does not switch to a malformed clone %o", async (change) => {
  const writes = cloneServer({ ...copy, ...change });
  const select = vi.fn();
  render(<CopyPublishedVersion version={published} onComplete={select} />, { wrapper });
  await confirmCopy();
  await screen.findByText(/Podklady se změnily/);
  expect(writes).toHaveLength(1);
  expect(select).not.toHaveBeenCalled();
});

it("rejects a different source version returned for the same plan", async () => {
  const writes = cloneServer(copy, { ...published, id: id(23) });
  render(<CopyPublishedVersion version={published} onComplete={vi.fn()} />, { wrapper });
  fireEvent.click(screen.getByRole("button", { name: cloneLabel }));
  await screen.findByText(/Podklady se změnily/);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(writes).toEqual([]);
});

it.each([
  ["cycle_weeks", "Nastavit týdny výuky", "cycle"],
  ["time_slots", "Nastavit zvonění", "setup"],
  ["assignments", "Úvazky a počty hodin", "teaching"],
])("routes missing %s to the corresponding preparation step", async (field, label, step) => {
  const prepare = vi.fn();
  const data = { ...overview(), entries: [], workloads: [], [field]: [] };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/overview")) return Response.json(data);
    return Response.json(
      path.endsWith("/teaching-assignments") ? [{ id: id(5), consecutive_periods: 1 }] : [],
    );
  });
  render(
    <TimetableEditor planId={version.teaching_plan_id} version={version} onPrepare={prepare} />,
    { wrapper },
  );
  fireEvent.click(await screen.findByRole("button", { name: label }));
  expect(prepare).toHaveBeenCalledWith(step);
  expect(screen.queryByRole("table", { name: "Sestavení rozvrhu" })).toBeNull();
});
