import type {
  EnrollmentTransferPreview,
  EnrollmentTransferResult,
} from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { RecordScopeProvider } from "@core/records/scope";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { useBulkEnrollment } from "@modules/school/classes/hooks/useBulkEnrollment";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";

const baseUrl = apiClient.getConfig().baseUrl;
const id = crypto.randomUUID();
const classId = crypto.randomUUID();
const year = crypto.randomUUID();
const source = crypto.randomUUID();
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };
const transfer = { student_id: id, target_class_id: classId };
const scope = { school_year_id: year, effective_on: interval.start };
const preview: EnrollmentTransferPreview = {
  ...scope,
  preview_revision: "a".repeat(64),
  planned_until: interval.end,
  confirmation_available: true,
  conflict_count: 0,
  rows: [
    {
      ...transfer,
      current_class_id: source,
      current_class_name: "1.B",
      target_class_name: "1.A",
      current_enrollment_id: crypto.randomUUID(),
      current_enrollment_action: "close",
      affected_memberships: [],
      conflicts: [],
      joining_groups: [],
      leaving_groups: [],
      selected_for_retirement: false,
      student_name: "Eva Bílá",
      student_record_code: null,
    },
  ],
};
const receipt: EnrollmentTransferResult = {
  ...scope,
  rows: [
    {
      ...transfer,
      previous_enrollment_id: mustExist(preview.rows[0]).current_enrollment_id,
      new_enrollment_id: crypto.randomUUID(),
    },
  ],
};

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

async function school(data: Partial<EnrollmentTransferPreview> = {}) {
  const calls: unknown[] = [];
  const confirm = vi.fn(() => Response.json(receipt));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === "/api/v1/school/classes")
      return Response.json([
        { id: classId, name: "1.A", school_year_id: year },
        { id: source, name: "1.B", school_year_id: year },
        { id: "past", name: "1.A", school_year_id: "past" },
      ]);
    if (req.method !== "POST") return new Response(null, { status: 404 });
    calls.push(await req.json());
    if (path.endsWith("/bulk-preview")) return Response.json({ ...preview, ...data });
    if (path.endsWith("/bulk-confirm")) return confirm();
    return new Response(null, { status: 404 });
  });
  const { result } = renderHook(
    () =>
      useBulkEnrollment({
        student: {
          id,
          name: "Eva Bílá",
          enrollments: [
            {
              school_year_id: year,
              target_id: source,
              target_name: "1.B",
              id: "old",
              person_id: id,
              account_id: null,
              valid_from: interval.start,
              valid_to: "2027-01-01",
            },
          ],
        },
        target: classId,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <RecordCatalogProvider catalog={{ resources, workflows }}>
            <RecordScopeProvider value={{ defaults: { school_year_id: year }, interval }}>
              <BrowserRouter>
                <ConfirmProvider>{children}</ConfirmProvider>
              </BrowserRouter>
            </RecordScopeProvider>
          </RecordCatalogProvider>
        </QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.availableClasses).toHaveLength(1));
  const review = async () => {
    await act(async () => {
      await result.current.preview.mutateAsync();
    });
    await waitFor(() => expect(result.current.snapshot).toBeTruthy());
  };
  const submit = () => act(() => result.current.assign.mutate());
  return { result, calls, confirm, review, submit };
}

it("checks resolutions again and confirms the reviewed end-exclusive interval", async () => {
  const { result, calls, review, submit } = await school({ planned_until: "2026-10-01" });
  act(() => result.current.setLastDay("2026-09-30"));
  await review();
  const membership = crypto.randomUUID();
  act(() => {
    result.current.toggleMembership(membership, true);
    result.current.toggleMembership(membership, true);
    result.current.toggleEnrollment("remove", true);
    result.current.toggleEnrollment("remove", false);
  });
  expect(result.current.needsPreview).toBe(true);
  await review();
  await waitFor(() => expect(result.current.needsPreview).toBe(false));
  submit();
  await waitFor(() => expect(result.current.saved).toBe(1));
  const first = {
    ...scope,
    transfers: [transfer],
    valid_to: "2026-10-01",
    close_membership_ids: [],
    retire_enrollment_ids: [],
  };
  const next = { ...first, close_membership_ids: [membership] };
  expect(calls).toEqual([
    first,
    next,
    { ...next, expected_revision: preview.preview_revision, command_id: expect.any(String) },
  ]);
  expect(result.current.selected).toEqual([]);
  expect(result.current.dirty).toBe(false);
});

it("resolves the source on the effective date and rejects dates outside the year", async () => {
  const { result, calls } = await school();
  act(() => result.current.setDate("2027-01-01"));
  expect(result.current.availableClasses).toHaveLength(2);
  act(() => result.current.setTarget(source));
  act(() => result.current.setDate("2026-12-31"));
  expect(result.current.target).toBe("");
  act(() => result.current.setDate(interval.end));
  expect(result.current.validDate).toBe(false);
  act(() => result.current.preview.mutate());
  await waitFor(() => expect(result.current.preview.isError).toBe(true));
  expect(calls).toEqual([]);
});

it.each([
  { school_year_id: crypto.randomUUID() },
  { effective_on: "2026-09-02" },
  { planned_until: "2027-02-01" },
  { preview_revision: "" },
  { rows: [] },
  { rows: [{ ...mustExist(preview.rows[0]), target_class_id: source }] },
  { rows: [{ ...mustExist(preview.rows[0]), student_id: crypto.randomUUID() }] },
])("rejects a preview outside the selected scope %j", async (change) => {
  const { result } = await school(change);
  act(() => result.current.preview.mutate());
  await waitFor(() => expect(result.current.preview.isPending).toBe(false));
  await waitFor(() =>
    expect(result.current.preview.isError || result.current.preview.isSuccess).toBe(true),
  );
  expect(result.current.snapshot).toBeNull();
  expect(result.current.needsPreview).toBe(true);
});

it.each([
  { rows: [] },
  { school_year_id: "other" },
  { rows: [{ ...receipt.rows[0], student_id: "other" }] },
])("keeps the original selection on an unrelated receipt %j", async (change) => {
  const { result, review, submit, confirm } = await school();
  await review();
  confirm.mockReturnValueOnce(Response.json({ ...receipt, ...change }));
  submit();
  await waitFor(() =>
    expect(result.current.assign.isError || result.current.assign.isSuccess).toBe(true),
  );
  expect(result.current.selected).toEqual([id]);
  expect(result.current.uncertain).toBe(true);
  expect(result.current.saved).toBe(0);
});
