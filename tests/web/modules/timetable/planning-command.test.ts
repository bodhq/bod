import type { PlanningCommand } from "@bod/api-client/types.gen";

import { useAuthStore } from "@core/auth/store";
import { usePlanningCommand } from "@modules/timetable/workspace/hooks/usePlanningCommand";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(cleanup);

it("shares an in-flight confirmation and preserves its identity after a lost response", async () => {
  const { result } = renderHook(() => usePlanningCommand());
  const send = vi
    .fn(async (body: PlanningCommand) => body.command_id)
    .mockRejectedValueOnce(new Error("offline"));
  const apply = (revision = "r1", room = "A") =>
    result.current("substitution", revision, { room }, send);
  const responses = await Promise.allSettled([apply(), apply()]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(responses.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  const id = mustExist(send.mock.calls[0])[0].command_id;
  expect(await apply()).toBe(id);
  expect(await apply("r2")).not.toBe(id);
  expect(await apply("r1", "B")).not.toBe(id);
  expect(send).toHaveBeenCalledTimes(4);
});

it("requires a revision and propagates stale data without resubmitting", async () => {
  const { result } = renderHook(() => usePlanningCommand());
  const error = Object.assign(new Error(), { reason: "stale_revision" });
  const send = vi.fn().mockRejectedValue(error);
  await expect(result.current("save", "", {}, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await expect(result.current("save", "old", {}, send)).rejects.toMatchObject({
    reason: "stale_revision",
    cause: error,
  });
  expect(send).toHaveBeenCalledTimes(1);
});

it("isolates pending writes across sessions", async () => {
  const { result } = renderHook(() => usePlanningCommand());
  const sessionVersion = useAuthStore.getState().sessionVersion;
  const send = vi.fn(async (body: PlanningCommand) => body.command_id);
  try {
    const previous = result.current("save", "r1", {}, send);
    useAuthStore.setState({ sessionVersion: sessionVersion + 1 });
    const current = result.current("save", "r1", {}, send);
    await expect(previous).rejects.toThrow();
    expect(await current).not.toBe(mustExist(send.mock.calls[0])[0].command_id);
  } finally {
    useAuthStore.setState({ sessionVersion });
  }
});
