import type { AttendanceReviewRead } from "@bod/api-client/types.gen";

import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { getAttendanceReview, resolveAttendance } from "@modules/classbook/attendance/api";
import { useAttendanceResolution } from "@modules/classbook/attendance/hooks/useAttendanceResolution";
import "@modules/classbook/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { absence } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";

vi.mock("@modules/classbook/attendance/api", () => ({
  getAttendanceReview: vi.fn(),
  resolveAttendance: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const rows = [{ ...absence, id: "later", starts_at: "2026-10-14T07:00:00Z" }, absence];

function open(records: AttendanceReviewRead[] = rows, busy = false) {
  const close = vi.fn();
  const client = new QueryClient();
  const { result, rerender } = renderHook(
    (current: AttendanceReviewRead[]) => useAttendanceResolution(current, close, busy),
    {
      initialProps: records,
      wrapper: ({ children }) => (
        <BrowserRouter>
          <QueryClientProvider client={client}>
            <ConfirmProvider>{children}</ConfirmProvider>
          </QueryClientProvider>
        </BrowserRouter>
      ),
    },
  );
  act(() => {
    result.current.setSelection([...records.map((row) => row.id), absence.id]);
    result.current.setReason("  Nemoc  ");
  });
  const submit = () => act(() => result.current.submit());
  return { result, rerender, close, submit };
}

it.each([
  { updated_at: "2026-10-15T00:00:00Z" },
  { can_decide: false },
  { excuse_state: "pending" as const },
])("rejects a stale selection after %o", (update) => {
  const { result, rerender, submit } = open();
  rerender(rows.map((row) => ({ ...row, ...update })));
  expect(result.current.invalid).toBe(true);
  submit();
  expect(result.current.mutation.isIdle).toBe(true);
  expect(resolveAttendance).not.toHaveBeenCalled();
});

it("deduplicates selections and sends the original revisions and trimmed reason", async () => {
  const { close, submit, result } = open();
  submit();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(resolveAttendance).toHaveBeenCalledWith({
    resolution: "excused",
    reason: "Nemoc",
    records: rows.map((row) => ({ id: row.id, expected_updated_at: row.updated_at })),
  });
  expect(result.current.dirty).toBe(false);
});

async function lost(resolution: "excused" | "unexcused" | "unresolved" = "excused") {
  vi.mocked(resolveAttendance).mockRejectedValueOnce({ status: 504 });
  const editor = open();
  act(() => editor.result.current.setResolution(resolution));
  editor.submit();
  await waitFor(() => expect(editor.result.current.uncertain).toBe(true));
  act(() => {
    editor.result.current.setReason("Jiný důvod");
    editor.result.current.setSelection([]);
    editor.result.current.setResolution("unresolved");
  });
  expect(editor.result.current.selection).toHaveLength(2);
  expect(editor.result.current.resolution).toBe(resolution);
  return editor;
}

it.each([
  "excused",
  "unexcused",
  "unresolved",
] as const)("verifies %s after timeout without replay", async (resolution) => {
  const { submit, close } = await lost(resolution);
  vi.mocked(getAttendanceReview).mockResolvedValueOnce(
    rows
      .map((row) => ({
        ...row,
        excuse_reason: "Nemoc",
        is_excused: resolution === "excused",
        unexcused_at: resolution === "unexcused" ? row.updated_at : null,
      }))
      .reverse(),
  );
  submit();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(getAttendanceReview).toHaveBeenCalledWith({ from: "2026-10-12", to: "2026-10-15" });
  expect(resolveAttendance).toHaveBeenCalledOnce();
});

it.each(
  [rows.slice(1), [{ ...mustExist(rows[0]), updated_at: "2026-10-15T00:00:00Z" }, absence]].map(
    (current) => ({ current }),
  ),
)("blocks replay when a record vanished or changed ($#)", async ({ current }) => {
  const { submit, close, result } = await lost();
  vi.mocked(getAttendanceReview).mockResolvedValueOnce(current);
  submit();
  await waitFor(() => expect(result.current.verification.isError).toBe(true));
  expect(resolveAttendance).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(result.current.locked).toBe(true);
});

it("replays the exact original payload only if all revisions are unchanged", async () => {
  const { submit, close } = await lost();
  vi.mocked(getAttendanceReview).mockResolvedValueOnce(rows);
  submit();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  const calls = vi.mocked(resolveAttendance).mock.calls;
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual(calls[0]);
});
