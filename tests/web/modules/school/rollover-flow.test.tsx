import type { RolloverState } from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { RolloverClasses } from "@modules/school/years/rollover/components/RolloverClasses";
import { RolloverGroups } from "@modules/school/years/rollover/components/RolloverGroups";
import { RolloverWorkloads } from "@modules/school/years/rollover/components/RolloverWorkloads";
import { useYearRollover } from "@modules/school/years/rollover/hooks/useYearRollover";
import { YearRollover } from "@modules/school/years/rollover/views/YearRollover";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const original = apiClient.getConfig().baseUrl;
const key = "bod.school.rollover:owner:admin:";
const id = crypto.randomUUID();
const commandId = crypto.randomUUID();
const result = {
  plan_id: id,
  class_ids: ["new"],
  group_ids: [],
  graduated_student_ids: [],
  student_count: 1,
};
const base = "/api/v1/school/year-rollovers";
const data: Record<string, unknown[]> = {
  "/api/v1/admin/users": [],
  "/api/v1/school/school-years": [
    { id: "now", name: "První", starts_on: "2020-09-01", ends_on: "2050-09-01" },
    { id: "next", name: "Druhý", starts_on: "2050-09-01", ends_on: "2051-09-01" },
  ],
  "/api/v1/school/classes": [{ id: "A", name: "1.A", grade_level: 1, school_year_id: "now" }],
  "/api/v1/school/class-enrollments": [
    { class_id: "A", student_id: "student", valid_from: "2050-08-31" },
    { class_id: "A", student_id: "former", valid_from: "2049-09-01", valid_to: "2050-08-31" },
  ],
  "/api/v1/timetable/teaching-plans": [{ id: "plan", school_year_id: "now" }],
  "/api/v1/timetable/teaching-assignments": [{ id: "work", teaching_plan_id: "plan" }],
  "/api/v1/timetable/timetable-versions": ["one", "two"].map((id) => ({
    id,
    teaching_plan_id: "plan",
  })),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
  localStorage.removeItem(key);
});

function school() {
  const state: RolloverState = {
    id,
    revision: "v1",
    status: "preview",
    stale: false,
    can_confirm: true,
    completed_at: null,
    result: null,
    expires_at: new Date(Date.now() + 600000).toISOString(),
    request: { source_school_year_id: "now", target_school_year_id: "next" },
    offset: 0,
    limit: 10,
    students: [],
    total_students: 0,
  };
  const confirm = vi.fn(() => Response.json(result));
  const writes: unknown[] = [];
  const previews: unknown[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    id: "owner",
    active_role: "admin",
    permissions: ["school.manage", "users.manage"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "GET" && data[path]) return Response.json(data[path]);
    if (req.method === "GET" && path === base + "/" + id) return Response.json(state);
    if (req.method === "POST" && path === base + "/previews") {
      state.request = await req.json();
      previews.push(state.request);
      return Response.json({
        ...state,
        classes: state.request.classes,
        group_count: 0,
        teaching_plan_count: Number(state.request.copy_teaching_assignments),
      });
    }
    if (req.method === "POST" && path === base + "/" + id + "/confirm") {
      writes.push(await req.json());
      return confirm();
    }
    return new Response(null, { status: 404 });
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <BrowserRouter>
            <ConfirmProvider>{children}</ConfirmProvider>
          </BrowserRouter>
        </RecordCatalogProvider>
      </QueryClientProvider>
    );
  }
  return { wrapper, state, writes, previews, confirm };
}

async function open(saved?: boolean) {
  const env = school();
  if (saved !== undefined)
    localStorage.setItem(
      key,
      JSON.stringify({ planId: id, commandId, attempted: saved, revision: "v1" }),
    );
  const { result: model } = renderHook(() => useYearRollover(vi.fn()), { wrapper: env.wrapper });
  await waitFor(() => {
    expect(model.current.source?.id).toBe("now");
    expect(model.current.pendingData).toBe(false);
    if (saved !== undefined) expect(model.current.savedState.isSuccess).toBe(true);
  });
  if (saved === undefined) act(() => model.current.next());
  const preview = async () => {
    act(() => model.current.makePreview.mutate());
    await waitFor(() => expect(model.current.canConfirm).toBe(true));
    act(() => model.current.setAcknowledged(true));
  };
  return { ...env, model, preview };
}

it("transfers only active students and rejects a removed split destination", async () => {
  const { model, previews } = await open();
  expect(model.current.students.map((s) => s.student_id)).toEqual(["student"]);
  let target = "";
  act(() => {
    target = model.current.addTarget("A");
  });
  act(() => model.current.setDestination("student", target));
  act(() => model.current.removeTarget(target));
  expect(model.current.validDestinations).toBe(false);
  act(() => model.current.makePreview.mutate());
  await waitFor(() => expect(model.current.makePreview.isError).toBe(true));
  expect(previews).toEqual([]);
  act(() => {
    model.current.setDestination("student", null);
    model.current.update("A", { target_name: " 2.B " });
    model.current.setCopyTeaching(true);
    model.current.setCopyGroups(false);
  });
  act(() => model.current.makePreview.mutate());
  await waitFor(() => expect(model.current.step).toBe(2));
  expect(previews).toMatchObject([
    {
      classes: [{ target_name: "2.B" }],
      copy_groups: false,
      copy_teaching_assignments: false,
      student_destinations: [{ student_id: "student", target_class_name: null }],
    },
  ]);
  act(() => model.current.back());
  act(() => model.current.chooseSource("next"));
  expect(model.current.drafts).toEqual([]);
  expect(model.current.target).toBeUndefined();
});

it("requires a fresh preview after changing the workload or replacing a plan version", async () => {
  const { model, preview, writes } = await open();
  act(() => model.current.setCopyTeaching(true));
  await preview();
  act(() => model.current.selectAssignments(["work", "work"]));
  expect(model.current.acknowledged).toBe(false);
  expect(model.current.needsPreview).toBe(true);
  act(() => model.current.selectSourceVersion("plan", "one"));
  act(() => model.current.selectSourceVersion("plan", "two"));
  expect(model.current.sourceVersionIds).toEqual(["two"]);
  expect(model.current.canConfirm).toBe(false);
  act(() => model.current.confirm.mutate());
  await waitFor(() => expect(model.current.confirm.isError).toBe(true));
  expect(writes).toEqual([]);
});

it.each([
  { stale: true },
  { status: "expired" },
  { revision: "v2" },
  { id: crypto.randomUUID() },
  { expires_at: "invalid" },
  { expires_at: "2000-01-01" },
  { can_confirm: false },
  { blocking_issues: [{ code: "blocked" }] },
])("blocks changed state %j at both confirmation boundaries", async (change) => {
  const active = await open();
  await active.preview();
  Object.assign(active.state, change);
  act(() => active.model.current.confirm.mutate());
  await waitFor(() => expect(active.model.current.confirm.isError).toBe(true));
  expect(active.writes).toEqual([]);
  cleanup();
  const resumed = await open(true);
  Object.assign(resumed.state, change);
  act(() => resumed.model.current.resumeSaved.mutate());
  await waitFor(() => expect(resumed.model.current.resumeSaved.isError).toBe(true));
  expect(resumed.writes).toEqual([]);
});

it("keeps a single command across a lost response and reopening the page", async () => {
  const { model, preview, confirm, writes } = await open();
  await preview();
  confirm.mockReturnValueOnce(new Response(null, { status: 503 }));
  act(() => model.current.confirm.mutate());
  await waitFor(() => expect(model.current.confirmationUncertain).toBe(true));
  const reference = JSON.parse(mustExist(localStorage.getItem(key)));
  expect(reference).toEqual({
    planId: id,
    revision: "v1",
    commandId: expect.any(String),
    attempted: true,
  });
  cleanup();
  const reopened = school();
  const view = renderHook(() => useYearRollover(vi.fn()), { wrapper: reopened.wrapper });
  await waitFor(() => expect(view.result.current.savedState.isSuccess).toBe(true));
  await waitFor(() => expect(view.result.current.pendingData).toBe(false));
  act(() => view.result.current.resumeSaved.mutate());
  await waitFor(() => expect(view.result.current.result).toEqual(result));
  expect(writes).toEqual([{ command_id: reference.commandId, expected_revision: "v1" }]);
  expect(reopened.writes).toEqual(writes);
});

it("recovers a completed result without a second write", async () => {
  const { state, model, writes } = await open(true);
  Object.assign(state, { status: "completed", result, can_confirm: false });
  act(() => model.current.resumeSaved.mutate());
  await waitFor(() => expect(model.current.result).toEqual(result));
  expect(writes).toEqual([]);
  act(() => model.current.close());
  expect(localStorage.getItem(key)).toBeNull();
});

it("requires explicit acknowledgement and removes the finished plan on close", async () => {
  const { wrapper, writes } = school();
  render(<YearRollover ready />, { wrapper });
  const button = (name: string) => screen.findByRole("button", { name });
  fireEvent.click(await button("Připravit nový rok"));
  const next = await button("Pokračovat k třídám");
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  fireEvent.click(await button("Zkontrolovat převod"));
  const submit = await button("Potvrdit převod do nového roku");
  expect(submit).toBeDisabled();
  const check = await screen.findByRole("checkbox", { name: /Zkontroloval/ });
  await waitFor(() => expect(check).toBeEnabled());
  fireEvent.click(check);
  fireEvent.click(submit);
  fireEvent.click(await button("Hotovo"));
  expect(writes).toHaveLength(1);
  expect(localStorage.getItem(key)).toBeNull();
});

it.each([
  ["stale_rollover_preview", "rollover.expired"],
  ["rollover_blocking_issues", "rollover.blocked"],
  ["rollover_groups_incomplete", "rollover.incompleteGroups"],
  ["rollover_block_incomplete", "rollover.incompleteBlock"],
  ["rollover_preference_scope_missing", "rollover.preferenceScopeMissing"],
  ["rollover_preference_parameters_invalid", "rollover.preferenceInvalid"],
] as const)("distinguishes rejection %s from an uncertain write", async (reason, message) => {
  const { model, preview, confirm, writes } = await open();
  await preview();
  confirm.mockReturnValueOnce(
    Response.json(
      {
        error: { reason, context: { assignment_ids: ["work", 42, "work"] } },
      },
      { status: 409 },
    ),
  );
  act(() => model.current.confirm.mutate());
  await waitFor(() => expect(model.current.confirm.isError).toBe(true));
  expect(model.current.errorMessage).toBe(model.current.t(message));
  expect(model.current.confirmationUncertain).toBe(false);
  const incomplete = reason === "rollover_block_incomplete";
  expect(model.current.handledError).toBe(incomplete);
  expect([...model.current.affectedAssignments]).toEqual(incomplete ? ["work"] : []);
  expect(JSON.parse(mustExist(localStorage.getItem(key)))).toMatchObject({ attempted: false });
  expect(writes).toHaveLength(1);
});

it("checks the server after a lost response and requires a new acknowledgement", async () => {
  const { model, preview, confirm, writes } = await open();
  await preview();
  confirm.mockReturnValueOnce(new Response(null, { status: 503 }));
  act(() => model.current.confirm.mutate());
  await waitFor(() => expect(model.current.confirmationUncertain).toBe(true));
  act(() => model.current.recover.mutate());
  await waitFor(() => expect(model.current.recover.isSuccess).toBe(true));
  expect(model.current.acknowledged).toBe(false);
  expect(model.current.confirmationUncertain).toBe(false);
  act(() => model.current.confirm.mutate());
  await waitFor(() => expect(model.current.confirm.isError).toBe(true));
  expect(writes).toHaveLength(1);
});

it("restores an unsubmitted plan for editing and forgets it without confirming", async () => {
  const { model, state, writes } = await open(false);
  Object.assign(state.request, {
    copy_groups: true,
    copy_teaching_assignments: true,
    teaching_assignment_ids: ["work"],
    source_timetable_version_ids: ["one"],
    classes: [{ source_class_id: "A", target_name: "2.C" }],
    student_destinations: [{ student_id: "student", target_class_name: "2.C" }],
  });
  act(() => model.current.resumeSaved.mutate());
  await waitFor(() => expect(model.current.step).toBe(1));
  expect(model.current.drafts).toMatchObject([{ target_name: "2.C", outcome: "transfer" }]);
  expect(model.current.destinations.student).toBe(mustExist(model.current.drafts[0]).key);
  expect(model.current.sourceVersionIds).toEqual(["one"]);
  expect([...model.current.selectedAssignments]).toEqual(["work"]);
  expect(model.current.acknowledged).toBe(false);
  act(() => model.current.forgetSaved());
  expect(localStorage.getItem(key)).toBeNull();
  expect(writes).toEqual([]);
});

it("does not restore a saved plan for a removed school year", async () => {
  const { state, model, writes } = await open(false);
  state.request.target_school_year_id = "removed";
  act(() => model.current.resumeSaved.mutate());
  await waitFor(() => expect(model.current.resumeSaved.isError).toBe(true));
  expect(model.current.dirty).toBe(false);
  expect(writes).toEqual([]);
});

it("counts each active member once after a split and excludes expired memberships", async () => {
  const { wrapper, model, state, preview, writes } = await open();
  const fallback = globalThis.fetch;
  const member = { group_id: "g", student_id: "student", valid_from: "2050-08-31" };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/teaching-groups"))
      return Response.json([
        { id: "g", name: "Angličtina", membership_mode: "explicit", school_year_id: "now" },
        { id: "ended", name: "Němčina", membership_mode: "explicit", school_year_id: "now" },
      ]);
    if (path.endsWith("/teaching-group-memberships"))
      return Response.json([
        member,
        member,
        { ...member, student_id: "former" },
        { ...member, group_id: "ended", valid_from: "2049-09-01", valid_to: "2050-08-31" },
      ]);
    return fallback(req);
  });
  let split = "";
  act(() => {
    split = model.current.addTarget("A");
  });
  act(() => {
    model.current.update(split, { target_name: "2.C" });
    model.current.setDestination("student", split);
  });
  Object.assign(state, {
    group_targets: [
      {
        source_group_id: "g",
        target_group_id: "g1",
        target_group_name: "AJ",
        name_source: "explicit",
      },
      {
        source_group_id: "g",
        target_group_id: "g2",
        target_group_name: "2.B",
        target_class_name: "2.B",
        name_source: "target_class",
      },
      {
        source_group_id: "ended",
        target_group_id: "g3",
        target_group_name: "NJ",
        name_source: "source_group",
      },
    ],
  });
  await preview();
  render(<RolloverGroups model={model.current} />, { wrapper });
  const table = await screen.findByRole("table");
  expect(screen.getAllByText("2.C (1)")).toHaveLength(1);
  expect(table).not.toHaveTextContent("2.B (1)");
  for (const label of [
    "Vlastní název",
    "Podle cílové třídy",
    "Převzato z původní skupiny",
    "Ověřit po převodu",
  ])
    expect(table).toHaveTextContent(label);
  expect(writes).toEqual([]);
});

it("preserves unrelated teaching and excludes groups absent from the target year", async () => {
  const { model, state, wrapper, preview, writes } = await open();
  const fallback = globalThis.fetch;
  vi.stubGlobal("fetch", async (req: Request) =>
    new URL(req.url).pathname.endsWith("/teaching-assignments")
      ? Response.json(["work", "extra", "blocked"].map((id) => ({ id, teaching_plan_id: "plan" })))
      : fallback(req),
  );
  const lesson = {
    group_name: "1.A",
    teacher_name: "Černá",
    subject_name: "Čeština",
    periods: [{ cycle_week_id: "week", cycle_week_name: "A", periods: 2 }],
  };
  Object.assign(state, {
    workload_review: [
      { ...lesson, id: "work", subject_name: "Matematika" },
      { ...lesson, id: "extra" },
    ],
    skipped_workload_review: [{ ...lesson, id: "blocked", skip_reasons: ["group_not_copied"] }],
    copied_assignment_ids: ["work"],
  });
  act(() => model.current.setCopyTeaching(true));
  await preview();
  await waitFor(() => expect(model.current.workloadContextPending).toBe(false));
  expect(model.current.workloadContextError).toBeNull();
  const view = render(<RolloverWorkloads model={model.current} />, { wrapper });
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "cestina" } });
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  expect(screen.getAllByRole("checkbox")[1]).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Vybrat výsledky hledání" }));
  expect([...model.current.selectedAssignments]).toEqual(["work", "extra"]);
  expect(model.current.acknowledged).toBe(false);
  view.rerender(<RolloverWorkloads model={model.current} />);
  fireEvent.click(screen.getByRole("button", { name: "Vynechat výsledky hledání" }));
  expect([...model.current.selectedAssignments]).toEqual(["work"]);
  fireEvent.change(search, { target: { value: "nenalezeno" } });
  expect(screen.getByText("Výběru nic neodpovídá")).toBeVisible();
  expect(writes).toEqual([]);
});

it("keeps the student exception visible when its split target disappears", async () => {
  const { model, wrapper, previews } = await open();
  const panel = render(<RolloverClasses model={model.current} />, { wrapper });
  const refresh = () => panel.rerender(<RolloverClasses model={model.current} />);
  fireEvent.click(screen.getByText("Rozdělit 1.A do další třídy"));
  refresh();
  const split = mustExist(screen.getAllByRole("textbox", { name: "Nový název třídy" })[1]);
  fireEvent.change(split, { target: { value: "2.Z" } });
  refresh();
  const destination = () => screen.getByLabelText("Zařazení v novém roce");
  fireEvent.click(screen.getByText("Výjimky žáků"));
  await chooseOption(destination(), "2.Z");
  refresh();
  expect(model.current.destinations.student).toBe(model.current.included[1]?.key);
  fireEvent.click(screen.getByText("Třídy"));
  fireEvent.click(screen.getByText("Odebrat cílovou třídu 2.Z"));
  refresh();
  fireEvent.click(screen.getByText("Výjimky žáků"));
  expect(screen.getByText(/Předchozí výběr již není dostupný/)).toBeVisible();
  expect(model.current.validDestinations).toBe(false);
  await chooseOption(destination(), "Bez zařazení, ukončené studium");
  refresh();
  expect(model.current.destinations.student).toBeNull();
  await chooseOption(destination(), "Podle převodu vlastní třídy");
  expect(model.current.destinations).not.toHaveProperty("student");
  expect(model.current.validDestinations).toBe(true);
  expect(previews).toEqual([]);
});
