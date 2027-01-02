import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { AssignmentRequests } from "@modules/timetable/preparation/assignment-requests/views/AssignmentRequests";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

const row = {
  id: "proposal",
  revision: "v7",
  teacher_id: "person",
  status: "proposed",
  source_group_id: "g",
  subject_id: "s",
  target_school_year_id: "y",
  valid_from: "2027-09-01",
  valid_to: "2028-09-01",
  note: "Pokračování skupiny",
};

async function openRequests(teacher: boolean) {
  const writes: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "account",
      person_id: "person",
      display_name: "Jana Nová",
      active_role: teacher ? "teacher" : "admin",
      permissions: [teacher ? "timetable.assignment.request" : "timetable.assignment.review"],
    } as User,
  });
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (request.method !== "GET") {
      writes.push(request.clone());
      return Response.json({ ...row, status: "approved" });
    }
    if (path.endsWith("/assignment-requests"))
      return Response.json([
        row,
        { ...row, id: "prior", status: "approved", note: "Historie", decision_note: "Ověřeno" },
        ...(teacher ? [{ ...row, teacher_id: "other", id: "another", note: "Jiný učitel" }] : []),
      ]);
    if (path.endsWith("/assignment-request-choices"))
      return Response.json([
        {
          ...row,
          source_group_name: "2.A",
          subject_name: "Čeština",
          target_school_year_name: "2027/28",
        },
      ]);
    return Response.json([]);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <AssignmentRequests />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("Pokračování skupiny");
  expect(screen.getByText(/Ověřeno/)).toBeVisible();
  return writes;
}

it.each([
  ["approve", "Schválit žádost"],
  ["reject", "Zamítnout žádost"],
  ["withdraw", "Stáhnout žádost"],
])("submits %s only on the actionable proposal with its reviewed revision", async (decision, name) => {
  const writes = await openRequests(decision === "withdraw");
  const forbidden = decision === "withdraw" ? "Schválit žádost" : "Stáhnout žádost";
  expect(screen.queryByRole("button", { name: forbidden })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Pokračování skupiny")).toBeVisible();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "  Důvod  " } });
  fireEvent.click(dialog.getByRole("button", { name }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/assignment-requests\/proposal\/decision$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    decision,
    expected_revision: "v7",
    note: "Důvod",
  });
});

it("requires a course and restores the exclusive end date when creating a request", async () => {
  const writes = await openRequests(true);
  const name = "Požádat o výuku";
  fireEvent.click(screen.getByRole("button", { name }));
  const dialog = within(await screen.findByRole("dialog"));
  const submit = dialog.getByRole("button", { name });
  expect(submit).toBeDisabled();
  fireEvent.click(dialog.getByRole("combobox"));
  fireEvent.click(await screen.findByRole("option", { name: /Čeština/ }));
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    source_group_id: "g",
    subject_id: "s",
    target_school_year_id: "y",
    valid_from: row.valid_from,
    valid_to: row.valid_to,
    note: null,
  });
});
