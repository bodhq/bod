import { apiClient } from "@core/api/client";
import { useReadGrantActions, useReadGrants } from "@modules/timetable/access/api";
import "@modules/timetable/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: "" });
  vi.unstubAllGlobals();
});

const input = {
  user_id: "student",
  group_id: "g",
  valid_from: "2026-09-10",
  valid_to: "2026-09-11",
  starts_at: "2026-09-09T08:00:00Z",
  ends_at: "2026-09-10T12:00:00Z",
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const writes: Record<string, string>[] = [];
  let failure = "";
  let reads = 0;
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET")
      return Response.json([{ ...input, id: "grant", revision: "r" + ++reads }]);
    writes.push(await req.json());
    return failure
      ? Response.json({ error: { code: "RESOURCE_CONFLICT", reason: failure } }, { status: 409 })
      : Response.json({ id: "grant" });
  });
  const { result } = renderHook(() => ({ rows: useReadGrants(), actions: useReadGrantActions() }), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return {
    result,
    writes,
    fail: (reason: string) => {
      failure = reason;
    },
  };
}

it("sends a fresh command id and refreshes the grant after a conflicting revoke", async () => {
  const { result, writes, fail } = setup();
  await act(async () => {
    await result.current.actions.create(input);
  });
  expect(writes[0]).toEqual({ ...input, command_id: expect.any(String) });
  await waitFor(() => expect(result.current.rows.data?.[0]).toBeDefined());
  const grant = result.current.rows.data?.[0];
  fail("stale_revision");
  await act(async () => {
    await expect(result.current.actions.revoke(grant)).rejects.toThrow(
      /Pověření se mezitím změnilo/,
    );
  });
  expect(writes[1]).toEqual({ command_id: expect.any(String), expected_revision: grant.revision });
  expect(writes[1].command_id).not.toEqual(writes[0].command_id);
  await waitFor(() => expect(result.current.rows.data?.[0]?.revision).not.toBe(grant.revision));
});

it.each([
  ["inactive_user", "Účet už není aktivní"],
  ["dates_invalid", "Vyberte dny výuky"],
  ["interval_invalid", "Přístup musí končit"],
])("explains rejected access for %s", async (reason, message) => {
  const { result, fail } = setup();
  fail("timetable_read_grant_" + reason);
  await act(async () => {
    await expect(result.current.actions.create(input)).rejects.toThrow(message);
  });
});
