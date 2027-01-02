import type { GradeRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { FamilyGrades } from "@modules/grading/gradebook/views/FamilyGrades";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { grade } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";
import { openActions, render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const published: GradeRead = { ...grade, status: "published", published_at: grade.created_at };
const marks: GradeRead[] = [
  published,
  { ...published, id: "old", graded_on: "2026-10-10", assessment_title: "Čtení", value: "4" },
  { ...published, id: "excluded", graded_on: "2026-10-08", assessment_title: "Sloh" },
  { ...published, id: "other", student_id: "other", assessment_title: "Cizí známka" },
  { ...grade, id: "hidden", assessment_title: "Návrh" },
  { ...published, id: "removed", status: "withdrawn", assessment_title: "Stažený test" },
];
const average = {
  average: "3.5",
  contributions: [
    { grade_id: "old", weight: "3", numeric_value: "4", value: "4" },
    { grade_id: "mark", weight: "1", numeric_value: "2", value: "2" },
  ],
  exclusions: { excluded: "replaced" },
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function show(query = "", data: unknown = average, records = marks, pending = false) {
  history.replaceState(null, "", "/app/grading" + query);
  useAuthStore.setState({
    user: {
      id: "account",
      person_id: "p",
      active_role: "student",
      permissions: ["grading.read"],
    } as User,
  });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (!url.pathname.endsWith("/grades/average")) return Response.json([]);
    calls.push(url);
    return Response.json(data);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <FamilyGrades grades={records} pending={pending} />
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  return calls;
}

it("limits the history to the signed-in student and plots included grades oldest first", async () => {
  const calls = show();
  expect(await screen.findByText("3,5")).toBeVisible();
  expect(calls[0]?.searchParams.get("student_id")).toBe("p");
  expect(calls[0]?.searchParams.get("period_from")).toBe(grade.period_from);
  for (const hidden of ["Návrh", "Cizí známka", "Stažený test"])
    expect(screen.queryByText(hidden)).toBeNull();
  expect(screen.getByText("Nahrazeno opravnou známkou")).toBeVisible();
  expect(document.querySelector("polyline[points='0,75 100,25']")).toBeInTheDocument();
  openActions(screen.getByRole("button", { name: "Jak se počítá" }));
  expect(await screen.findByText("3,50")).toBeInTheDocument();
  expect(screen.getAllByText("Nahrazeno opravnou známkou")).toHaveLength(2);
});

it("resets the subject when switching to withdrawn records and hides the average", async () => {
  show("?subject=s");
  await screen.findByText("3,5");
  fireEvent.click(screen.getByRole("radio", { name: "Stažená" }));
  expect(await screen.findByText("Stažený test")).toBeVisible();
  expect(screen.queryByText("Diktát")).toBeNull();
  expect(screen.queryByText("3,5")).toBeNull();
  expect(new URLSearchParams(location.search).has("subject")).toBe(false);
});

it("clears an empty date range and opens the grade in its original term", async () => {
  const calls = show("?from=2026-10-11&to=2026-10-11");
  expect(screen.getByText("Výběru neodpovídá žádné hodnocení.")).toBeVisible();
  expect(calls).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit všechna data" }));
  openActions(mustExist((await screen.findByText("Čtení")).closest("button")));
  fireEvent.click(await screen.findByText("Možnosti známky"));
  const params = new URLSearchParams(location.search);
  expect(params.get("grade")).toBe("old");
  expect(params.get("term")).toBe([grade.subject_id, grade.period_from, grade.period_to].join(":"));
});

it("shows no zero or trend when no grade counts", async () => {
  show("", { average: null, contributions: [] });
  expect(await screen.findByText(/zatím žádná známka do průměru/)).toBeVisible();
  expect(screen.queryByText("Vývoj započtených známek")).toBeNull();
});

it("keeps the previous student's results out of a loading detail", () => {
  expect(show("?subject=s", average, marks, true)).toEqual([]);
  expect(screen.queryByText("Diktát")).toBeNull();
});
