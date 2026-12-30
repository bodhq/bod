import {
  previewExpired,
  usePreviewExpiry,
} from "@modules/timetable/workspace/hooks/usePreviewExpiry";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("expires only the active review and resets on a fresh preview", () => {
  vi.useFakeTimers();
  const preview = (ms: number) => ({ expires_at: new Date(Date.now() + ms).toISOString() });
  const { result, rerender } = renderHook(usePreviewExpiry, { initialProps: preview(500) });
  expect(result.current).toBe(false);
  rerender(preview(1000));
  act(() => vi.advanceTimersByTime(999));
  expect(result.current).toBe(false);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toBe(true);
  rerender(preview(1000));
  expect(result.current).toBe(false);
});

it("checks the clock again on submit even when a background tab delayed timers", () => {
  vi.useFakeTimers();
  const preview = { expires_at: new Date(Date.now() + 5000).toISOString() };
  expect(previewExpired(preview)).toBe(false);
  vi.setSystemTime(new Date(preview.expires_at));
  expect(previewExpired(preview)).toBe(true);
  expect(previewExpired({ expires_at: "invalid" })).toBe(true);
});
