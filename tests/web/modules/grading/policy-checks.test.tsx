import type { PolicyDraftRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/grading/i18n";
import { PolicyChecks } from "@modules/grading/policies/components/PolicyChecks";
import { PolicyReview } from "@modules/grading/policies/components/PolicyReview";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const policy: PolicyDraftRead = {
  id: "p",
  revision: "r1",
  version: 1,
  title: "Pravidla",
  policy_text: "Váhy",
  effective_from: "2026-09-01",
  effective_to: "2027-09-01",
  subject_id: null,
  created_at: "2026-08-20T08:00:00Z",
  created_by: "user",
  previous_id: null,
  school_year_id: "y",
  series_id: "series",
  source_document_reference: "Řád",
};
const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function setup(data: object = {}, status = 200) {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    requests.push(req.clone());
    return Response.json({ policy_draft_id: policy.id, findings: [], ...data }, { status });
  });
  const view = mountWorkspace(<PolicyChecks policy={policy} />);
  const submit = screen.getByRole("button", { name: "Ověřit vzorové hodnocení" });
  return { view, requests, submit };
}

function change(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

it("checks normalized weights and unique marks and invalidates findings on edits", async () => {
  const { submit, requests } = setup({
    findings: [{ field: "scale", code: "scale_value_not_allowed", value: "B", severity: "error" }],
  });
  const [weight, scale] = screen.getAllByRole("textbox");
  change(mustExist(weight), "0");
  expect(submit).toBeDisabled();
  change(mustExist(weight), "1,25");
  change(mustExist(scale), "A\n A ");
  expect(submit).toBeDisabled();
  change(mustExist(scale), "A\n B ");
  fireEvent.click(submit);
  expect(await screen.findByText(/„B“ ve stupnici/)).toBeVisible();
  expect(mustExist(requests[0]).url).toMatch(/policy-drafts\/p\/check-grade$/);
  expect(await mustExist(requests[0]).json()).toEqual({ weight: "1.25", scale: ["A", "B"] });
  change(mustExist(scale), "A");
  expect(screen.queryByText(/„B“ ve stupnici/)).toBeNull();
});

it("never describes a missing check as a successful assessment", async () => {
  fireEvent.click(setup({}, 404).submit);
  expect(await screen.findByText(/Kontrola neproběhla/)).toBeVisible();
});

it("rejects a clean result for a different policy", async () => {
  fireEvent.click(setup({ policy_draft_id: "other" }).submit);
  await screen.findByRole("alert");
  expect(screen.queryByText(/Váha a stupnice odpovídají/)).toBeNull();
});

it("clears the check when the draft revision changes", async () => {
  const { view, submit } = setup();
  fireEvent.click(submit);
  await screen.findByText(/Váha a stupnice odpovídají/);
  view.rerender(<PolicyChecks policy={{ ...policy, revision: "r2" }} />);
  expect(screen.queryByText(/Váha a stupnice odpovídají/)).toBeNull();
});

it("validates the range and sends distinct allowed marks with the chosen severity", async () => {
  const { requests } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Přidat kontrolní podmínku" }));
  const dialog = within(await screen.findByRole("dialog"));
  const save = dialog.getByRole("button", { name: "Uložit" });
  change(dialog.getByRole("textbox", { name: /Nejmenší/ }), "2,5");
  const max = dialog.getByRole("textbox", { name: /Největší/ });
  change(max, "2");
  expect(save).toBeDisabled();
  change(max, "5");
  change(dialog.getByRole("textbox", { name: /Hodnoty/ }), "A\nB\n A ");
  await chooseOption(dialog.getByRole("combobox"), "Vyžaduje posouzení");
  fireEvent.click(save);
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(mustExist(requests[0]).url).toMatch(/policy-drafts\/p\/constraints$/);
  expect(await mustExist(requests[0]).json()).toMatchObject({
    allowed_values: ["A", "B"],
    min_weight: "2.5",
    max_weight: "5",
    severity: "human_review",
  });
});

it("compares only applicable drafts and drops the finding for a changed grade", async () => {
  useAuthStore.setState({
    user: { id: "staff", active_role: "teacher", permissions: ["school.manage"] } as User,
  });
  const record = {
    group_id: "g",
    subject_id: "math",
    graded_on: "2026-09-01",
    weight: "2",
    scale: ["A"],
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/teaching-groups")) return Response.json([{ id: "g", school_year_id: "y" }]);
    if (path.endsWith("/policy-drafts"))
      return Response.json([
        policy,
        { ...policy, id: "other", title: "Jiný rok", school_year_id: "other" },
        { ...policy, id: "old", title: "Minulé období", effective_to: record.graded_on },
        { ...policy, id: "language", title: "Jazyk", subject_id: "language" },
      ]);
    return Response.json({ policy_draft_id: "p", findings: [] });
  });
  const view = mountWorkspace(<PolicyReview record={record} />);
  const selector = await screen.findByRole("combobox");
  fireEvent.keyDown(selector, { key: "ArrowDown" });
  const option = await screen.findByRole("option", { name: /Pravidla/ });
  expect(screen.queryByRole("option", { name: /Jiný rok|Minulé období|Jazyk/ })).toBeNull();
  fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 });
  fireEvent.click(option);
  await screen.findByText(/Váha a stupnice odpovídají/);
  view.rerender(<PolicyReview record={{ ...record, weight: "3" }} />);
  expect(screen.queryByText(/Váha a stupnice odpovídají/)).toBeNull();
});
