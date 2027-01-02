import type { GradeRead } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ClassificationDrafts } from "@modules/grading/academic/components/ClassificationDrafts";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
const stamp = "2026-10-12T10:00:00Z";
const grade: GradeRead = {
  id: "mark",
  student_id: "student",
  student_name: "Jan Malý",
  subject_id: "subject",
  subject_name: "Matematika",
  group_id: "group",
  created_by: "teacher",
  created_at: stamp,
  updated_at: stamp,
  published_at: stamp,
  status: "published",
  period_from: "2026-09-01",
  period_to: "2027-02-01",
  graded_on: "2026-10-12",
  scale: ["1", "2", "3", "4", "5"],
  value: "2",
  revision: "r1",
  weight: "1",
  comment: null,
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

function setup(sources: GradeRead[]) {
  const commands: unknown[] = [];
  const draft = { ...grade, proposed_value: "2", justification: "Pokrok", source_grades: [grade] };
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname === "/api/v1/grading/grades") {
      const offset = Number(url.searchParams.get("offset"));
      return Response.json(sources.slice(offset, offset + Number(url.searchParams.get("limit"))));
    }
    if (url.pathname !== "/api/v1/grading/classification-drafts")
      return new Response(null, { status: 404 });
    if (req.method === "POST") {
      commands.push(await req.json());
      return Response.json(draft);
    }
    return Response.json([
      draft,
      { ...draft, id: "other", subject_id: "other", justification: "Jiný předmět" },
      { ...draft, id: "classmate", student_id: "other", justification: "Jiný žák" },
    ]);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ClassificationDrafts grade={grade} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return commands;
}

function create() {
  fireEvent.click(screen.getByRole("button", { name: "Připravit návrh klasifikace" }));
}

it("opens only the stored source snapshot for the current subject", async () => {
  setup([]);
  await screen.findByText("Pokrok");
  expect(screen.queryByText("Jiný předmět")).toBeNull();
  expect(screen.queryByText("Jiný žák")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Otevřít podklady/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Pokrok");
  expect(screen.getByRole("table")).toHaveTextContent("2");
});

it("submits only selected published grades for the same course and period", async () => {
  const commands = setup([
    grade,
    { ...grade, id: "second", value: "1" },
    { ...grade, id: "draft", status: "draft" },
    { ...grade, id: "prior", period_to: "2025-01-01" },
    { ...grade, id: "outside", group_id: "other" },
    { ...grade, id: "classmate", student_id: "other" },
  ]);
  create();
  const all = await screen.findByRole("checkbox", { name: /Zahrnout všechny/ });
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  fireEvent.click(all);
  fireEvent.click(screen.getByText("Vymazat výběr podkladů"));
  expect(all).not.toBeChecked();
  const mark = screen.getByRole("checkbox", { name: "1" });
  fireEvent.click(mark);
  fireEvent.click(mark);
  fireEvent.click(screen.getByRole("checkbox", { name: "2" }));
  const submit = screen.getByRole("button", { name: "Uložit" });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: /Navrhovaný/ }), {
    target: { value: " 2 " },
  });
  fireEvent.change(screen.getByRole("textbox", { name: /Odůvodnění/ }), {
    target: { value: " Pokrok " },
  });
  fireEvent.click(submit);
  await waitFor(() =>
    expect(commands).toMatchObject([
      {
        student_id: grade.student_id,
        group_id: grade.group_id,
        subject_id: grade.subject_id,
        period_from: grade.period_from,
        period_to: grade.period_to,
        source_grade_ids: [grade.id],
        proposed_value: "2",
        justification: "Pokrok",
      },
    ]),
  );
});

it("prevents bulk selection above the 200 source limit", async () => {
  setup(Array.from({ length: 201 }, (_, i) => ({ ...grade, id: String(i) })));
  create();
  expect(await screen.findByRole("checkbox", { name: /Zahrnout všechny/ })).toBeDisabled();
  expect(screen.getAllByRole("checkbox")).toHaveLength(31);
});
