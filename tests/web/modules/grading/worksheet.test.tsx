import type { AssessmentRead } from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { useAssessmentRoster } from "@modules/grading/assessments/api";
import { AssessmentWorksheet } from "@modules/grading/assessments/components/AssessmentWorksheet";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const assessment: AssessmentRead = {
  id: "test",
  title: "Diktát",
  scale: ["1", "2", "3", "4", "5"],
  scale_values: {},
  group_id: "g",
  subject_id: "s",
  revision: "r1",
  weight: "1",
  status: "published",
  created_by: "teacher",
  kind: "test",
  graded_on: "2026-10-10",
  created_at: "2026-10-08T10:00:00Z",
  published_at: "2026-10-09T10:00:00Z",
  period_from: "2026-09-01",
  period_to: "2027-01-31",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl });
});

async function sheet(preview: Record<string, unknown> = {}, editor = true, existing = false) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    id: editor ? "teacher" : "other",
    permissions: ["grading.write", "grading.read"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const path = mustExist(url.pathname.split("/").at(-1));
    if (path === "gradebook")
      return Response.json({
        student_total: 2,
        students: [
          { student_id: "p", name: "Eva Malá", grades: [] },
          { student_id: "q", name: "Jan Malý", grades: [] },
        ],
      });
    if (path === "outcomes" && existing)
      return Response.json([
        {
          id: "absence",
          assessment_id: "test",
          student_id: "p",
          revision: "v1",
          status: "absent",
          published: false,
          note: "Nemoc",
        },
      ]);
    if (path === "outcomes" || path === "users") return Response.json([]);
    if (req.method !== "POST") return new Response(null, { status: 404 });
    const body = await req.json();
    calls.push({ path, body });
    if (path.endsWith("preview"))
      return Response.json({
        assessment_id: "test",
        confirmation_available: true,
        preview_revision: "check",
        ...(body.entries
          ? { entries: body.entries.map((entry: object) => ({ ...entry, conflicts: [] })) }
          : {}),
        ...preview,
      });
    return Response.json({ assessment_id: "test" });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <AssessmentWorksheet assessment={assessment} />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  const first = await screen.findByText("Eva Malá");
  const row = within(mustExist(first.closest("tr")));
  async function review() {
    fireEvent.click(screen.getByText("Zkontrolovat zápis"));
    return screen.findByRole("button", { name: "Uložit koncepty" });
  }
  return { calls, row, review };
}

it("moves between pupils by keyboard and submits only the reviewed draft", async () => {
  const { row, calls, review } = await sheet();
  const inputs = row.getAllByRole("radio");
  fireEvent.keyDown(mustExist(inputs[0]), { key: "2" });
  expect(inputs[1]).toHaveFocus();
  fireEvent.keyDown(mustExist(inputs[1]), { key: "Enter" });
  const next = mustExist(screen.getByText("Jan Malý").closest("tr"));
  expect(next).toContainElement(document.activeElement as HTMLElement);
  fireEvent.keyDown(mustExist(document.activeElement), { key: "3" });
  fireEvent.keyDown(mustExist(document.activeElement), { key: "Delete" });
  fireEvent.change(row.getByRole("textbox"), { target: { value: "Shoda" } });
  const save = await review();
  const entries = [{ student_id: "p", value: "2", comment: "Shoda" }];
  expect(calls).toEqual([{ path: "batch-preview", body: { entries } }]);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(calls[1]).toMatchObject({
    path: "batch-drafts",
    body: { entries, expected_preview_revision: "check" },
  });
});

it.each([
  { confirmation_available: false },
  { assessment_id: "other" },
  { entries: [] },
  { entries: [{ student_id: "q", value: "1", conflicts: [] }] },
  { entries: [{ student_id: "p", value: "5", conflicts: [] }] },
  { entries: [{ student_id: "p", value: "1", conflicts: ["grade_already_exists"] }] },
])("blocks a mismatched or unavailable batch preview %j", async (preview) => {
  const { row, calls, review } = await sheet(preview);
  fireEvent.click(mustExist(row.getAllByRole("radio")[0]));
  const save = await review();
  expect(save).toBeDisabled();
  expect(screen.getByRole("alert")).toBeVisible();
  expect(calls).toHaveLength(1);
});

it("requires a reason for absence and sends it only on confirmation", async () => {
  const { row, calls, review } = await sheet();
  fireEvent.click(screen.getByText("Bez známky"));
  fireEvent.click(row.getByText("Nepřítomen"));
  expect(screen.getByRole("button", { name: "Zkontrolovat zápis" })).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: /Důvod změny/ }), {
    target: { value: "Nemoc" },
  });
  const save = await review();
  expect(calls[0]?.body).toEqual({ entries: [{ student_id: "p", status: "absent", note: null }] });
  fireEvent.click(save);
  await waitFor(() => expect(calls[1]?.body.reason).toBe("Nemoc"));
});

it("keeps another teacher's assessment read only", async () => {
  const { row, calls } = await sheet({}, false);
  expect(row.queryByRole("radio")).toBeNull();
  expect(screen.queryByText("Zkontrolovat zápis")).toBeNull();
  expect(calls).toEqual([]);
});

it.each([
  "v1",
  "v2",
])("checks the saved absence revision before publication (%s)", async (revision) => {
  const { calls } = await sheet(
    {
      outcomes: [
        {
          student_id: "p",
          outcome_id: "absence",
          status: "absent",
          revision,
          conflicts: [],
          recipients: [],
        },
      ],
    },
    true,
    true,
  );
  fireEvent.click(screen.getByText("Bez známky"));
  fireEvent.click(screen.getByText("Zveřejnit načtené koncepty (1)"));
  const dialog = within(await screen.findByRole("dialog"));
  const publish = await dialog.findByRole("button", { name: "Zveřejnit" });
  expect(calls[0]?.body).toEqual({ outcome_ids: ["absence"] });
  if (revision === "v2") {
    expect(publish).toBeDisabled();
    expect(dialog.getByRole("alert")).toBeVisible();
  } else {
    expect(publish).toBeEnabled();
    fireEvent.click(publish);
    await waitFor(() => expect(calls[1]?.path).toBe("batch-outcomes-publish"));
  }
});

function loadPages(changes: Record<string, unknown> = {}) {
  const offsets: number[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const offset = Number(new URL(req.url).searchParams.get("grade_offset"));
    offsets.push(offset);
    return Response.json({
      grade_limit: 2,
      grade_offset: offset,
      grades_truncated: offset === 0,
      student_total: 2,
      students: [
        {
          student_id: "p",
          grades: offset === 0 ? [{ id: "a" }] : offset === 2 ? [{ id: "a" }, { id: "c" }] : [],
        },
        { student_id: "q", grades: offset === 0 ? [{ id: "b" }] : [] },
      ],
      ...(offset ? changes : {}),
    });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useAssessmentRoster(assessment, true), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { result, offsets };
}

it("continues from the returned grade page size and merges each mark once", async () => {
  const { result, offsets } = loadPages();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(offsets).toEqual([0, 2]);
  expect(result.current.data?.students.map((row) => row.grades.map((mark) => mark.id))).toEqual([
    ["a", "c"],
    ["b"],
  ]);
  expect(result.current.data?.grades_truncated).toBe(false);
});

it.each([
  { grade_offset: 0 },
  {
    students: [
      { student_id: "p", grades: [] },
      { student_id: "other", grades: [] },
    ],
  },
])("discards inconsistent follow-up pages %j", async (changes) => {
  const { result, offsets } = loadPages(changes);
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(offsets).toEqual([0, 2]);
  expect(result.current.error?.message).toContain("Výsledky se mezitím změnily");
});
