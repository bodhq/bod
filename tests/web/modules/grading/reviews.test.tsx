import type { User } from "@core/auth/api";

import { zClassificationReviewDraftCreate } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { AcademicTools } from "@modules/grading/academic/views/AcademicTools";
import "@modules/grading/i18n";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { grade } from "../../fixtures/teaching";
import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const { group_id, subject_id, period_from, period_to, student_id } = grade;
const course = { group_id, subject_id, period_from, period_to, school_year_id: "year" };
const row = { ...course, student_id, external_reference: "Spis 1", created_at: grade.updated_at };
const create = "Připravit podklad přezkoumání";

function panel(mark = grade) {
  return (
    <AcademicTools
      grade={mark}
      area="reviews"
      onAreaChange={vi.fn()}
      onClose={vi.fn()}
      identity={{ student: mark.student_name, group: mark.group_name, subject: mark.subject_name }}
    />
  );
}

function open(book = course) {
  useAuthStore
    .getState()
    .setSessionUser({ id: "manager", permissions: ["grading.manage"] } as User);
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/gradebook")) return Response.json(book);
    if (!path.endsWith("/classification-review-drafts")) return Response.json([]);
    if (req.method === "GET")
      return Response.json([
        { ...row, id: "current" },
        { ...row, id: "classmate", student_id: "other", external_reference: "Cizí spis" },
        { ...row, id: "old", school_year_id: "old", external_reference: "Starý spis" },
      ]);
    writes.push(req.clone());
    return Response.json({});
  });
  const view = mountWorkspace(panel());
  return { writes, view };
}

async function start() {
  const button = screen.getByRole("button", { name: create });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  return screen.findByLabelText(/Označení podkladu nebo spisu/);
}

it("shows only the current student's case for the resolved year", async () => {
  open();
  await screen.findByText("Spis 1");
  expect(screen.queryByText("Cizí spis")).toBeNull();
  expect(screen.queryByText("Starý spis")).toBeNull();
});

it("closes a pending review when the selected student changes", async () => {
  const { view, writes } = open();
  fireEvent.change(await start(), { target: { value: "Soukromá poznámka" } });
  view.rerender(panel({ ...grade, student_id: "other", id: "other" }));
  expect(screen.queryByDisplayValue("Soukromá poznámka")).toBeNull();
  expect(writes).toHaveLength(0);
});

it("submits a trimmed reference for exactly the selected student, year and subject", async () => {
  const { writes } = open();
  const input = await start();
  const fields = zClassificationReviewDraftCreate.shape;
  expect(input).toHaveAttribute(
    "maxlength",
    String(fields.external_reference.unwrap().unwrap().maxLength),
  );
  expect(screen.getByLabelText(/Poznámka k podkladu/)).toHaveAttribute(
    "maxlength",
    String(fields.note.unwrap().unwrap().maxLength),
  );
  fireEvent.change(input, { target: { value: "  Podklad 2  " } });
  fireEvent.click(screen.getByRole("button", { name: "Uložit" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    student_id,
    subject_id,
    period_from,
    period_to,
    school_year_id: "year",
    external_reference: "Podklad 2",
    note: null,
    assigned_to: null,
  });
});

it.each([
  { group_id: "other" },
  { subject_id: "other" },
  { school_year_id: "" },
  { period_from: "2020-01-01" },
  { period_to: "2020-12-31" },
])("rejects a mismatched gradebook before creating a review (%j)", async (change) => {
  const { writes } = open({ ...course, ...change });
  await screen.findByText(/Výsledky se mezitím změnily/);
  expect(screen.getByRole("button", { name: create })).toBeDisabled();
  expect(screen.queryByText("Spis 1")).toBeNull();
  expect(writes).toHaveLength(0);
});
