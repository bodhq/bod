import type { ActivityResult } from "@bod/api-client";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ActivityGradeFlow } from "@modules/assignments/activities/authoring/components/ActivityGradeFlow";
import "@modules/assignments/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function mount(content: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  render(content, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>
    ),
  });
  return client;
}

const teaching = {
  group_id: "g",
  group_name: "1.A",
  school_year_id: "y",
  school_year_name: "2026/27",
  subject_id: "s",
  subject_name: "Čeština",
  period_from: "2026-09-01",
  period_to: "2027-02-01",
  graded_on: "2026-10-12",
};
const result: ActivityResult = {
  attempt_id: "first",
  student_id: "student",
  student_name: "Jan Malý",
  student_record_code: "A1",
  submitted_at: "2026-10-12T10:00:00Z",
  number: 1,
  revision: "r1",
  points: 6,
  max_points: 8,
  teaching_context: teaching,
  grade_conversion_blockers: [],
  can_convert_to_grade: true,
  can_create_grade_proposal: true,
};

it("checks each scale entry, duplicates and the number of grades", () => {
  mount(
    <ActivityGradeFlow result={result} version="v" offset={0} name="Jan Malý" onClose={vi.fn()} />,
  );
  const input = screen.getByRole("textbox", { name: /Hodnoticí škála/ });
  const scale = Array.from({ length: 20 }, (_, i) => String(i + 1)).join("\n");
  for (const value of ["A\n A ", "x".repeat(101), scale + "\n21"]) {
    fireEvent.change(input, { target: { value } });
    expect(screen.getByText(/Zadejte 1 až 20 různých hodnot/)).toBeVisible();
  }
  fireEvent.change(input, { target: { value: scale } });
  expect(screen.queryByText(/Zadejte 1 až 20 různých hodnot/)).toBeNull();
});

it.each([
  "ok",
  "different-attempt",
  "different-proposal",
  "blocked",
])("rechecks the proposal before conversion (%s)", async (mode) => {
  const writes: Request[] = [];
  const checks: URL[] = [];
  const proposal = { id: "proposal", value: "2", weight: "0.125" };
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method === "POST") writes.push(req.clone());
    if (url.pathname.endsWith("/results")) {
      checks.push(url);
      return Response.json([
        {
          ...result,
          can_convert_to_grade: mode !== "blocked",
          attempt_id: mode === "different-attempt" ? "other" : result.attempt_id,
          grade_proposal_id: mode === "different-proposal" ? "other" : proposal.id,
        },
      ]);
    }
    return Response.json(
      url.pathname.endsWith("/convert") ? { attempt_id: "first", grade_id: "grade" } : proposal,
    );
  });
  const client = mount(
    <ActivityGradeFlow result={result} version="v" offset={30} name="Jan Malý" onClose={vi.fn()} />,
  );
  const save = screen.getByRole("button", { name: "Uložit návrh známky" });
  expect(save).toBeDisabled();
  await chooseOption(screen.getByRole("combobox", { name: /Známka/ }), "2");
  const weight = screen.getByRole("textbox", { name: /Váha známky/ });
  for (const value of ["0", "-1", "1.23456", "100000000", "1e2"]) {
    fireEvent.change(weight, { target: { value } });
    expect(save).toBeDisabled();
  }
  fireEvent.change(weight, { target: { value: "0,125" } });
  expect(save).toBeEnabled();
  fireEvent.click(save);
  const convert = await screen.findByRole("button", { name: "Vytvořit koncept známky" });
  await waitFor(() => expect(checks.length).toBeGreaterThan(0));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(mustExist(checks[0]).searchParams.get("graded_on")).toBe(teaching.graded_on);
  expect(mustExist(checks[0]).searchParams.get("offset")).toBe("30");
  expect(await mustExist(writes[0]).json()).toMatchObject({
    attempt_id: "first",
    expected_attempt_revision: "r1",
    value: "2",
    weight: "0.125",
  });
  if (mode !== "ok") {
    if (mode !== "different-proposal") await screen.findByText(/Pro zvolené datum nelze/);
    expect(convert).toBeDisabled();
    fireEvent.click(convert);
    expect(writes).toHaveLength(1);
    return;
  }
  await waitFor(() => expect(convert).toBeEnabled());
  fireEvent.click(convert);
  await screen.findByText("Koncept známky byl vytvořen");
  expect(writes).toHaveLength(2);
  expect(mustExist(writes[1]).url).toMatch(/grade-proposals\/proposal\/convert$/);
  expect(await mustExist(writes[1]).json()).toMatchObject({
    period_from: teaching.period_from,
    period_to: teaching.period_to,
    graded_on: teaching.graded_on,
  });
});
