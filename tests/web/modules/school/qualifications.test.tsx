import type { QualificationRead } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  zListingApiV1SchoolTeacherQualificationsGetQuery as listing,
  zQualificationWrite,
} from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { useTeacherQualifications } from "@modules/school/qualifications/hooks/useTeacherQualifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const sessionVersion = useAuthStore.getState().sessionVersion;
const row: QualificationRead = {
  teacher_id: "teacher",
  subject_id: "math",
  status: "qualified",
  revision: "initial",
  valid_from: "2026-01-01",
  valid_to: "2026-09-01",
  source: "Diplom",
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ sessionVersion });
});

async function start(revision = row.revision, pageSize = 1) {
  const writes: Request[] = [];
  const offsets: string[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      writes.push(request.clone());
      return Response.json(row);
    }
    if (url.pathname.endsWith("/teacher/math")) return Response.json({ ...row, revision });
    const offset = mustExist(url.searchParams.get("offset"));
    offsets.push(offset);
    return Response.json(
      offset === "0"
        ? [
            ...Array.from({ length: pageSize - 1 }, (_, i) => ({
              ...row,
              subject_id: "other-" + i,
            })),
            row,
          ]
        : [],
    );
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useTeacherQualifications("teacher", vi.fn()), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <BrowserRouter>
        <QueryClientProvider client={client}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </QueryClientProvider>
      </BrowserRouter>
    ),
  });
  act(() => result.current.setSubject("math"));
  await waitFor(() => {
    expect(result.current.history.isSuccess).toBe(true);
    expect(result.current.detail.isSuccess).toBe(true);
  });
  act(() => result.current.open(row));
  return { result, writes, offsets };
}

it("blocks an edit if history no longer matches the selected pair", async () => {
  const { result, writes } = await start("later");
  expect(result.current.pairCurrent).toBe(false);
  expect(result.current.draft).toBeNull();
  act(() => result.current.setTeacher("next"));
  expect(result.current.subject).toBe("");
  expect(writes).toEqual([]);
});

it("loads every page and round trips an inclusive end day, revision and command", async () => {
  const size = mustExist(listing.shape.limit.unwrap().unwrap().maxValue);
  const { result, writes, offsets } = await start(row.revision, size);
  expect(offsets).toEqual(["0", String(size)]);
  expect(result.current.rows).toEqual([row]);
  expect(result.current.draft?.values.to).toBe("2026-08-31");
  const originalId = result.current.draft?.commandId;
  expect(result.current.valid).toBe(false);
  act(() => result.current.update({ source: "  Doklad  ", status: "not_qualified" }));
  expect(result.current.valid).toBe(true);
  const command = result.current.draft?.commandId;
  expect(command).not.toBe(originalId);
  await act(async () => {
    await result.current.save.mutateAsync();
  });
  expect(writes).toHaveLength(1);
  expect(writes[0]?.method).toBe("PUT");
  expect(await writes[0]?.json()).toEqual({
    valid_from: row.valid_from,
    valid_to: row.valid_to,
    source: "Doklad",
    status: "not_qualified",
    expected_revision: row.revision,
    close_previous: false,
    command_id: command,
  });
  expect(result.current.draft).toBeNull();
});

it("guards invalid periods and prevents a new session from saving a previous draft", async () => {
  const { result, writes } = await start();
  for (const patch of [
    { to: "2025-12-31" },
    { to: "", source: " " },
    { source: "a".repeat(mustExist(zQualificationWrite.shape.source.maxLength) + 1) },
  ]) {
    act(() => result.current.update(patch));
    expect(result.current.valid).toBe(false);
  }
  act(() => result.current.update({ source: "Nový doklad" }));
  expect(result.current.valid).toBe(true);
  useAuthStore.setState({ sessionVersion: sessionVersion + 1 });
  await act(async () => {
    await expect(result.current.save.mutateAsync()).rejects.toThrow();
  });
  expect(writes).toEqual([]);
  expect(result.current.changed).toBe(true);
});

it("targets only the selected period for removal", async () => {
  const { result, writes } = await start();
  const commandId = crypto.randomUUID();
  await act(async () => {
    await result.current.remove.mutateAsync({ row, commandId });
  });
  expect(writes[0]?.url).toMatch(/teacher\/math\/remove$/);
  expect(await writes[0]?.json()).toEqual({
    valid_from: row.valid_from,
    expected_revision: row.revision,
    command_id: commandId,
  });
});
