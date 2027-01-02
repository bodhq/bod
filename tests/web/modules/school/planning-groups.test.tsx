import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordScopeProvider } from "@core/records/scope";
import { usePlanningGroups } from "@modules/school/groups/hooks/usePlanningGroups";
import "@modules/school/i18n";
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };
const year = crypto.randomUUID();
const classroom = crypto.randomUUID();
const student = crypto.randomUUID();
const group = crypto.randomUUID();

const user = (id: string) =>
  ({ id, active_role: "admin", permissions: ["school.manage", "people.manage"] }) as User;

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

async function setup({
  preview = {},
  created = {},
  interrupt = false,
  changeAccount = false,
} = {}) {
  useAuthStore.getState().setSessionUser(user("staff"));
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "GET") {
      if (path.endsWith("/people"))
        return Response.json([{ id: student, is_active: true, name: "Jan" }]);
      if (path.endsWith("/classes"))
        return Response.json([{ id: classroom, name: "1.A", school_year_id: year }]);
      if (path.endsWith("/class-enrollments"))
        return Response.json([{ student_id: student, class_id: classroom }]);
      return Response.json([]);
    }
    writes.push(req.clone());
    if (path.endsWith("/teaching-groups")) {
      if (changeAccount) useAuthStore.getState().setSessionUser(user("other"));
      return Response.json({ ...(await req.json()), id: group, ...created });
    }
    if (path.endsWith("/preview") && interrupt) {
      interrupt = false;
      return Response.json({}, { status: 503 });
    }
    return Response.json({
      added: [student],
      retained: [],
      removed: [],
      blockers: [],
      preview_revision: "r1",
      confirmation_available: true,
      ...preview,
    });
  });
  let model: ReturnType<typeof usePlanningGroups>;
  function Probe() {
    model = usePlanningGroups();
    return null;
  }
  mountWorkspace(
    <RecordScopeProvider value={{ defaults: { school_year_id: year }, interval }}>
      <Probe />
    </RecordScopeProvider>,
  );
  await waitFor(() => expect(model.students.roster.has(student)).toBe(true));
  act(() => model.open());
  act(() => {
    model.setName("  Seminář  ");
    model.setChosen([student]);
  });
  await waitFor(() => expect(model.selectionValid).toBe(true));
  return { writes, current: () => model, save: () => act(() => model.save.mutate()) };
}

it("resumes a failed preview without creating a second group", async () => {
  const { current, save, writes } = await setup({ interrupt: true });
  save();
  await waitFor(() => expect(current().save.isError).toBe(true));
  expect(current().created?.id).toBe(group);
  save();
  await waitFor(() => expect(current().save.isSuccess).toBe(true));
  expect(writes.map((r) => new URL(r.url).pathname.split("/").pop())).toEqual([
    "teaching-groups",
    "preview",
    "preview",
    "confirm",
  ]);
  expect(await mustExist(writes[3]).json()).toMatchObject({
    expected_revision: "r1",
    selection: { student_ids: [student], on_date: interval.start, valid_to: interval.end },
  });
  expect(current().adding).toBe(false);
});

it.each([
  { added: ["other"] },
  { added: [] },
  { preview_revision: "" },
  { blockers: ["blocked"] },
  { affected_lesson_ids: ["lesson"] },
  { removed: ["other"] },
])("rejects an inconsistent or disruptive membership plan %#", async (preview) => {
  const { current, save, writes } = await setup({ preview });
  save();
  await waitFor(() => expect(current().save.isError).toBe(true));
  expect(writes).toHaveLength(2);
  expect(current().adding).toBe(true);
});

it.each([
  { changeAccount: true },
  { created: { school_year_id: "other" } },
  { created: { id: "" } },
])("stops before membership preview on a context mismatch %#", async (options) => {
  const { current, save, writes } = await setup(options);
  save();
  await waitFor(() => expect(current().save.isError).toBe(true));
  expect(writes).toHaveLength(1);
});

it("uses the selected class and school year for class-based membership", async () => {
  const { current, writes } = await setup();
  act(() => current().createClassGroup.mutate({ source_class_id: classroom }));
  await waitFor(() => expect(current().createClassGroup.isSuccess).toBe(true));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    school_year_id: year,
    source_class_id: classroom,
    membership_mode: "class_enrollment",
  });
  expect(current().adding).toBe(false);
});

it("finishes without another confirmation if the whole selection is already present", async () => {
  const { current, save, writes } = await setup({ preview: { added: [], retained: [student] } });
  save();
  await waitFor(() => expect(current().save.isSuccess).toBe(true));
  expect(writes).toHaveLength(2);
});

it("does not switch to a class group belonging to another class", async () => {
  const { current } = await setup({ created: { source_class_id: "other" } });
  act(() => current().createClassGroup.mutate({ source_class_id: classroom }));
  await waitFor(() => expect(current().createClassGroup.isError).toBe(true));
  expect(current().adding).toBe(true);
});

it("requires a nonempty period and distinct active pupils before creation", async () => {
  const { current, save, writes } = await setup();
  act(() => current().setChosen([student, student]));
  expect(current().selectionValid).toBe(false);
  act(() => {
    current().setChosen([student]);
    current().setTo(interval.start);
  });
  expect(current().validPeriod).toBe(false);
  save();
  await waitFor(() => expect(current().save.isError).toBe(true));
  expect(writes).toEqual([]);
});
