import { GrantDetails } from "@modules/timetable/access/components/GrantDetails";
import { useGrantForm } from "@modules/timetable/access/hooks/useGrantForm";
import { grantState, useGrantWindow } from "@modules/timetable/access/hooks/useGrantWindow";
import "@modules/timetable/i18n";
import { act, cleanup, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const create = vi.fn();
vi.mock("@modules/timetable/access/api", () => ({ useReadGrantActions: () => ({ create }) }));
vi.mock("@core/records/hooks/useWorkspaceRefresh", () => ({ useWorkspaceRefresh: () => vi.fn() }));
vi.mock("@modules/timetable/substitution/hooks/useTeachingResources", () => ({
  useTeachingResources: () => ({
    years: {
      isSuccess: true,
      data: [{ id: "school", starts_on: "2026-09-01", ends_on: "2027-09-01" }],
    },
    resources: { isSuccess: true, data: { school_year: { id: "school" }, groups: [{ id: "g" }] } },
  }),
}));
const grant = {
  id: "1",
  revision: "r",
  created_at: "2026-10-12T08:00:00Z",
  created_by: "admin",
  starts_at: "2026-10-12T09:00:00Z",
  ends_at: "2026-10-12T10:00:00Z",
  valid_from: "2026-10-12",
  valid_to: "2026-10-15",
  user_id: "u",
  group_id: "g",
  recipient_name: "Anna Nová",
  group_name: "1.A",
  revoked_by: null,
  revoked_at: null,
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(grant.created_at));
  create.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("saves the inclusive school dates as an exclusive end and checks expiration again at submit", async () => {
  const { result } = renderHook(useGrantForm);
  await expect(result.current.save()).rejects.toThrow();
  act(() => {
    result.current.choose({ id: "u", name: "Anna Nová", username: "anna" });
    result.current.select("g");
    result.current.setDates({ from: grant.valid_from, to: "2026-10-14" });
    result.current.setPeriod({ from: "2026-10-12T11:00", to: "2026-10-12T12:00" });
  });
  expect(result.current.ready).toBe(true);
  await result.current.save();
  expect(create).toHaveBeenCalledWith({
    valid_from: grant.valid_from,
    valid_to: grant.valid_to,
    user_id: "u",
    group_id: "g",
    starts_at: expect.any(String),
    ends_at: expect.any(String),
  });
  expect(Date.parse(create.mock.calls[0]?.[0].ends_at)).toBe(Date.parse(grant.ends_at));
  vi.setSystemTime(new Date(grant.ends_at));
  await expect(result.current.save()).rejects.toThrow();
  expect(create).toHaveBeenCalledOnce();
  act(() => result.current.setDates({ from: "2027-09-01", to: "2027-09-01" }));
  expect(result.current.group).toBe("");
  expect(result.current.ready).toBe(false);
});
it("moves planned access through both boundaries while open and gives revocation precedence", () => {
  const { result, unmount } = renderHook(() => useGrantWindow([grant]));
  expect(grantState(grant, result.current)).toBe("planned");
  act(() => vi.advanceTimersByTime(3600001));
  expect(grantState(grant, result.current)).toBe("current");
  vi.setSystemTime(new Date(grant.ends_at));
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(grantState(grant, result.current)).toBe("expired");
  const revoked = { ...grant, revoked_at: grant.ends_at, revoked_by: "admin" };
  expect(grantState(revoked, result.current)).toBe("revoked");
  unmount();
  render(<GrantDetails row={revoked} identify />);
  expect(screen.getByText("Anna Nová")).toBeVisible();
  expect(screen.getByText("1.A")).toBeVisible();
});
