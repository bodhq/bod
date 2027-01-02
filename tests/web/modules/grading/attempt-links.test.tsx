import type { GradeRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { AttemptGradeLinks } from "@modules/grading/assignment-links/components/AttemptGradeLinks";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { grade } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";
import { chooseOption, openActions, render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

function open(ids: string[] = [], link: string | null = null, grades: GradeRead[] = [grade]) {
  const writes: Request[] = [];
  const editing = vi.fn();
  useAuthStore.setState({ user: { id: "viewer", permissions: ["grading.read"] } as User });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (path.endsWith("/assignment-attempt"))
      return Response.json(link ? { attempt_id: link } : null);
    return Response.json(grades);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmProvider>
        <AttemptGradeLinks
          assignmentId="task"
          submissionId="submission"
          assignmentTitle="Diktát"
          attemptId="attempt"
          studentId={grade.student_id}
          groupId={grade.group_id}
          subjectId={grade.subject_id}
          gradeIds={ids}
          onEditingChange={editing}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { writes, editing };
}

it.each([
  null,
  "attempt",
  "another",
])("checks an existing draft's link before attaching it (%s)", async (link) => {
  const { writes, editing } = open([], link);
  fireEvent.click(screen.getByText("Připojit existující"));
  const form = within(await screen.findByRole("dialog"));
  const button = form.getByRole("button", { name: "Připojit známku" });
  expect(button).toBeDisabled();
  expect(editing).toHaveBeenLastCalledWith(true);
  await chooseOption(await form.findByRole("combobox"), "Známka 2, 12. 10. 2026");
  if (link) {
    expect(
      await form.findByText(link === "attempt" ? /už je připojená/ : /k jinému pokusu/),
    ).toBeVisible();
    expect(button).toBeDisabled();
    expect(writes).toEqual([]);
  } else {
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(mustExist(writes[0]).url).toMatch(/grades\/mark\/assignment-attempt$/);
    expect(await mustExist(writes[0]).json()).toMatchObject({
      attempt_id: "attempt",
      expected_revision: grade.revision,
    });
    await waitFor(() => expect(editing).toHaveBeenLastCalledWith(false));
  }
});

it("does not offer published marks as candidates", async () => {
  open([], null, [{ ...grade, status: "published" }]);
  fireEvent.click(screen.getByText("Připojit existující"));
  expect(await screen.findByText(/není dostupný koncept/)).toBeVisible();
  expect(screen.queryByRole("combobox")).toBeNull();
});

it("requires a reason to unlink a draft and only removes its association", async () => {
  const { writes } = open(["mark"]);
  await screen.findByText(/Odesláním komentáře/);
  openActions(screen.getByRole("button", { name: /Hodnocení pokusu/ }));
  fireEvent.click(await screen.findByText("Odpojit známku"));
  const form = within(await screen.findByRole("dialog"));
  const button = form.getByRole("button", { name: "Odpojit známku" });
  const input = form.getByRole("textbox");
  fireEvent.change(input, { target: { value: "   " } });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: "  Omyl  " } });
  fireEvent.click(button);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/assignment-attempt\/remove$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    attempt_id: "attempt",
    expected_revision: grade.revision,
    reason: "Omyl",
  });
});

it("keeps unavailable links distinct from the known published mark", async () => {
  open(["mark", "missing"], null, [{ ...grade, status: "published" }]);
  expect(await screen.findByText(/Připojená známka není/)).toBeVisible();
  expect(screen.queryByText(/Odesláním komentáře/)).toBeNull();
  openActions(screen.getByRole("button", { name: /Hodnocení pokusu/ }));
  expect(screen.queryByText("Odpojit známku")).toBeNull();
});
