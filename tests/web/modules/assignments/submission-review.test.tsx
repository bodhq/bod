import type { SubmissionRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { zFeedback } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/assignments/i18n";
import { SubmissionDetail } from "@modules/assignments/submissions/views/AssignmentSubmission";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const work: SubmissionRead = {
  id: "s1",
  assignment_id: "math",
  student_id: "anna",
  attempt: 2,
  text: "Řešení příkladu",
  feedback: null,
  feedback_at: null,
  feedback_by: null,
  late: false,
  submitted_at: "2026-09-10T10:00:00Z",
  revision: "r1",
  workflow_status: "submitted",
};
const next = vi.fn();
const onClose = vi.fn();

function detail(editable = true, canReturn = true, submission = work) {
  return (
    <SubmissionDetail
      submission={submission}
      assignmentTitle="Rovnice"
      studentName="Anna"
      groupId="g"
      subjectId="m"
      next={next}
      remaining={2}
      editable={editable}
      canReturn={canReturn}
      onClose={onClose}
    />
  );
}

function setup(history = {}, editable = true) {
  useAuthStore.setState({
    user: { id: "teacher", active_role: "teacher", permissions: ["assignments.read"] } as User,
  });
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({ ...work, feedback: "Doplň postup", revision: "r2" });
    }
    return Response.json(
      req.url.includes("/history")
        ? [
            {
              id: "old",
              submission_id: work.id,
              student_id: work.student_id,
              created_at: work.submitted_at,
              data: { attempt: 1, text: "Původní pokus", feedback: "První komentář" },
              ...history,
            },
          ]
        : [],
    );
  });
  return { writes, view: mountWorkspace(detail(editable)) };
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const comment = () =>
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Doplň postup" } });

it.each([
  "feedback",
  "return",
])("sends %s with the revision the teacher reviewed", async (action) => {
  const { writes, view } = setup();
  expect(screen.getByRole("button", { name: "Poslat zpětnou vazbu" })).toBeDisabled();
  expect(screen.getByRole("textbox")).toHaveAttribute(
    "maxlength",
    String(zFeedback.shape.feedback.maxLength),
  );
  comment();
  view.rerender(detail(true, true, { ...work, revision: "r2" }));
  if (action === "return")
    fireEvent.click(screen.getByRole("radio", { name: "Vrátit k doplnění" }));
  click(action === "return" ? "Vrátit k doplnění" : "Poslat zpětnou vazbu");
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toContain("/submissions/s1/" + action);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    feedback: "Doplň postup",
    expected_revision: "r1",
  });
  await screen.findByRole("button", { name: "Historie" });
});

it("shows prior attempts on request and keeps review navigation available to readers", async () => {
  setup({}, false);
  click("Historie");
  expect(await screen.findByText("Původní pokus")).toBeVisible();
  expect(screen.getByText("První komentář")).toBeVisible();
  click("Skrýt historii");
  expect(screen.queryByText("První komentář")).toBeNull();
  click("Další ke kontrole");
  await waitFor(() => expect(next).toHaveBeenCalled());
  click("Zpět");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it.each(["submission_id", "student_id"])("rejects history belonging to another %s", async (key) => {
  setup({ [key]: "other" }, false);
  click("Historie");
  await screen.findByRole("alert");
  expect(screen.queryByText("Původní pokus")).toBeNull();
});

it("removes the editor when feedback access is revoked", () => {
  const { view } = setup();
  comment();
  view.rerender(detail(false, false));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("does not submit a hidden return choice after losing the right to return work", () => {
  const { view } = setup();
  comment();
  fireEvent.click(screen.getByRole("radio", { name: "Vrátit k doplnění" }));
  view.rerender(detail(true, false));
  expect(screen.queryByRole("button", { name: "Vrátit k doplnění" })).toBeNull();
});
