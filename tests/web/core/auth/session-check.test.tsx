import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { getMe } from "@core/auth/api";
import { usePermissions } from "@core/auth/hooks/usePermissions";
import { useSessionCheck } from "@core/auth/hooks/useSessionCheck";
import { useAuthStore } from "@core/auth/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@core/auth/api", () => ({ getMe: vi.fn() }));
const user = {
  id: "teacher",
  active_role: "teacher",
  permissions: ["timetable.publish"],
  must_change_password: false,
} as User;
let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient();
  useAuthStore.getState().setSessionUser(user);
  vi.mocked(getMe).mockResolvedValue(user);
});
afterEach(() => {
  cleanup();
  client.clear();
  useAuthStore.getState().setUser(null);
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.useRealTimers();
});

async function advance(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function mount() {
  const hook = renderHook(
    () => {
      const { state } = useSessionCheck("protected");
      return { state, allowed: usePermissions()("timetable.publish") };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await advance();
  expect(hook.result.current).toEqual({ state: "ready", allowed: true });
  client.setQueryData(["restricted"], "draft");
  return hook;
}

it.each([
  ["permission withdrawal", { ...user, permissions: [] }],
  ["mandatory password change", { ...user, must_change_password: true }],
] satisfies [
  string,
  User,
][])("drops private data on %s while the tab stays visible", async (_, updated) => {
  const { result } = await mount();
  const version = useAuthStore.getState().sessionVersion;
  vi.mocked(getMe).mockResolvedValue(updated);
  await advance(59999);
  expect(getMe).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(getMe).toHaveBeenLastCalledWith(
    expect.objectContaining({ headers: { "X-Session-Refresh": "skip" } }),
  );
  expect(result.current.allowed).toBe(false);
  expect(client.getQueryData(["restricted"])).toBeUndefined();
  expect(useAuthStore.getState().sessionVersion).toBeGreaterThan(version);
});

it("checks a hidden tab on return and discards data after session expiry", async () => {
  const { result } = await mount();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await advance(120000);
  expect(getMe).toHaveBeenCalledTimes(1);
  vi.mocked(getMe).mockRejectedValue(Object.assign(new Error(), { code: "AUTH_UNAUTHENTICATED" }));
  visibility.mockReturnValue("visible");
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(getMe).toHaveBeenCalledTimes(2);
  expect(result.current.allowed).toBe(false);
  expect(client.getQueryData(["restricted"])).toBeUndefined();
});

it("rechecks access when the page is restored during a pending poll", async () => {
  const { result } = await mount();
  const slow = Promise.withResolvers<User>();
  vi.mocked(getMe)
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValue({ ...user, permissions: [] });
  await advance(60000);
  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  expect(getMe).toHaveBeenCalledTimes(2);
  await act(async () => {
    slow.resolve(user);
  });
  expect(getMe).toHaveBeenCalledTimes(3);
  expect(result.current.allowed).toBe(false);
  expect(client.getQueryData(["restricted"])).toBeUndefined();
});
