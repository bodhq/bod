import type { GradeRead } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { GradeChangeForm } from "@modules/grading/gradebook/components/GradeForms";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";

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

function open(mode: "correct" | "withdraw", patch: Partial<GradeRead> = {}) {
  const calls: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    calls.push(request.clone());
    return Response.json({ ...grade, revision: "r2" });
  });
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <GradeChangeForm grade={{ ...grade, ...patch }} mode={mode} onClose={close} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const submit = screen.getByRole("button", {
    name: mode === "correct" ? "Uložit opravu" : "Stáhnout hodnocení",
  });
  const reason = screen.getByRole("textbox", { name: /Důvod změny/ });
  fireEvent.change(reason, { target: { value: "   " } });
  expect(submit).toBeDisabled();
  fireEvent.change(reason, { target: { value: "Překlep" } });
  return {
    submit,
    calls,
    send: async () => {
      fireEvent.click(submit);
      await waitFor(() => expect(close).toHaveBeenCalledOnce());
      expect(calls).toHaveLength(1);
      const body = await mustExist(calls[0]).json();
      expect(body).toMatchObject({
        command_id: expect.any(String),
        expected_revision: "r1",
        reason: "Překlep",
      });
      return body;
    },
  };
}

it("withdraws a published mark without rewriting the mark or weight", async () => {
  const { calls, send } = open("withdraw");
  expect(screen.queryByRole("radio")).toBeNull();
  const body = await send();
  expect(calls[0]?.method).toBe("POST");
  expect(calls[0]?.url).toMatch(/grades\/mark\/withdraw$/);
  expect(Object.keys(body).sort()).toEqual(["command_id", "expected_revision", "reason"]);
});

it("corrects a mark with an explicit mapping and local decimal weight", async () => {
  const { submit, send, calls } = open("correct");
  const weight = screen.getByRole("textbox", { name: /Váha/ });
  fireEvent.change(weight, { target: { value: "0" } });
  expect(submit).toBeDisabled();
  fireEvent.change(weight, { target: { value: "1,5" } });
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("textbox", { name: /Slovní hodnocení/ }), {
    target: { value: "Oprava" },
  });
  expect(await send()).toMatchObject({
    value: "3",
    weight: "1.5",
    comment: "Oprava",
    graded_on: grade.graded_on,
    scale_values: { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 },
  });
  expect(calls[0]?.method).toBe("PATCH");
});

it("preserves the date, weight and scale of an assessment on correction", async () => {
  const { send } = open("correct", { assessment_id: "test", scale: ["A", "B"], value: "B" });
  expect(screen.getByRole("textbox", { name: /Váha/ })).toBeDisabled();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await chooseOption(screen.getByRole("combobox", { name: /Hodnota/ }), "A");
  const body = await send();
  expect(body.value).toBe("A");
  for (const key of ["graded_on", "weight", "scale_values"]) expect(body).not.toHaveProperty(key);
});

it.each([
  "2026-08-31",
  grade.period_to,
])("rejects corrections outside the half-open period on %s", (graded_on) => {
  const { submit, calls } = open("correct", { graded_on });
  expect(submit).toBeDisabled();
  expect(calls).toEqual([]);
});
