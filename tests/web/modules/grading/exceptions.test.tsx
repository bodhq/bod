import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/grading/i18n";
import {
  BlockedGrade,
  GradeExceptions,
} from "@modules/grading/policies/components/GradeExceptions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { grade } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const { group_id, subject_id, student_id, period_from, period_to, graded_on, scale, value } = grade;
const mark = {
  group_id,
  subject_id,
  student_id,
  period_from,
  period_to,
  graded_on,
  scale,
  value,
  weight: "4",
};
const finding = { policy_id: "rule", code: "weight_above_maximum" };
const error = {
  reason: "grading_policy_blocked",
  context: { exception_available: true, findings: [finding, finding] },
};
const receipt = {
  id: "receipt",
  revision: 3,
  justification: "Náhradní test",
  approved_at: "2026-10-12T08:00:00Z",
  expires_at: "2099-10-12T08:00:00Z",
};

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

function open({
  permission = true,
  eligible = true,
  changed = false,
  details,
}: {
  permission?: boolean;
  eligible?: boolean;
  changed?: boolean;
  details?: Record<string, unknown>;
} = {}) {
  const calls: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "teacher",
      permissions: permission ? ["grading.policy.override"] : ["grading.read"],
    } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    calls.push(req.clone());
    if (path.endsWith("/gradebook")) return Response.json({ ...mark, school_year_id: "year" });
    if (path.endsWith("/policies"))
      return Response.json([
        { id: "another", allow_exceptions: true },
        {
          id: "rule",
          revision: 7,
          allow_exceptions: eligible,
          snapshot: { draft: { title: "Testy" } },
        },
      ]);
    if (path.endsWith("/policies/exceptions"))
      return Response.json([{ ...receipt, status: "expired", id: "old" }]);
    if (path.endsWith("/old"))
      return Response.json({ ...receipt, id: "old", expires_at: "2020-01-01T00:00:00Z" });
    return Response.json({ ...receipt, ...details });
  });
  const entry = {
    ...grade,
    policy_context: [{ exception_id: "receipt" }, { exception_id: "receipt" }],
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmProvider>
        {details ? (
          <GradeExceptions grade={entry} />
        ) : (
          <BlockedGrade
            grade={mark}
            error={error}
            attempt={changed ? { ...mark, weight: "2" } : mark}
          />
        )}
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return calls;
}

it("drops a stale blocker after the teacher changes the weight", () => {
  expect(open({ changed: true })).toHaveLength(0);
  expect(screen.queryByText("Váha je větší než povolená.")).toBeNull();
});

it.each([
  { permission: false },
  { eligible: false },
])("requires both permission and an eligible policy %o", async (flags) => {
  const calls = open(flags);
  expect(await screen.findByText(/Upravte váhu nebo stupnici/)).toBeVisible();
  expect(screen.getAllByText("Váha je větší než povolená.")).toHaveLength(1);
  expect(screen.queryByRole("textbox")).toBeNull();
  if (flags.permission === false) expect(calls).toHaveLength(0);
});

it.each([
  [{ revoked_at: receipt.approved_at }, "Výjimka byla odvolána."],
  [{ used_by_grade_id: grade.id }, "Výjimka byla použita pro tuto známku."],
  [{ expires_at: "2020-01-01T00:00:00Z" }, "Platnost výjimky skončila."],
] as const)("shows each inactive receipt once without revocation %o", async (details, label) => {
  const calls = open({ details });
  expect(await screen.findByText(label)).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(screen.queryByText("Odvolat výjimku")).toBeNull();
});

it("checks previous decisions and grants and revokes against separate revisions", async () => {
  const calls = open();
  const submit = await screen.findByRole("button", { name: "Schválit jednorázovou výjimku" });
  expect(submit).toBeDisabled();
  fireEvent.click(await screen.findByRole("button", { name: /Platnost výjimky skončila/ }));
  expect(await screen.findByText("Náhradní test")).toBeVisible();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Náhradní test  " } });
  fireEvent.click(submit);
  fireEvent.click(await screen.findByRole("button", { name: "Odvolat výjimku" }));
  const confirm = within(await screen.findByRole("dialog"));
  fireEvent.click(confirm.getByRole("button", { name: "Odvolat výjimku" }));
  const writes = () => calls.filter((req) => req.method === "POST");
  await waitFor(() => expect(writes()).toHaveLength(2));
  const [grant, revoke] = writes();
  expect(mustExist(grant).url).toMatch(/policies\/rule\/exceptions$/);
  expect(await mustExist(grant).json()).toMatchObject({
    ...mark,
    expected_policy_revision: 7,
    justification: "Náhradní test",
  });
  expect(mustExist(revoke).url).toMatch(/exceptions\/receipt\/revoke$/);
  expect(await mustExist(revoke).json()).toMatchObject({ expected_revision: 3 });
});
