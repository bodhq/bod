import type { ScheduleLesson, SubstitutionWorkSummary } from "@bod/api-client/types.gen";

import { useAffectedLessons } from "@modules/timetable/substitution/absences/hooks/useAffectedLessons";
import { useSubstitutionWork } from "@modules/timetable/substitution/work/api";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";
import { readTimetable } from "./query-fixture";
import { extra, regular } from "./schedule-fixture";

const schedule = "/api/v1/timetable/schedule";
const absence = {
  teacher_id: regular.teacher_id,
  starts_at: "2026-10-23T08:00:00+02:00",
  ends_at: "2026-10-23T10:00:00+02:00",
};

it("uses strict interval overlap and excludes cancelled lessons and other teachers", async () => {
  const earlier = { ...regular, group_name: "1.A" };
  const rows: ScheduleLesson[] = [
    { ...regular, starts_at: absence.ends_at, ends_at: "2026-10-23T10:45:00+02:00" },
    { ...regular, starts_at: "2026-10-23T07:15:00+02:00", ends_at: absence.starts_at },
    { ...regular, change_type: "cancelled" },
    { ...regular, teacher_id: "another" },
    regular,
    earlier,
  ];
  const { wrapper } = readTimetable({ [schedule]: () => rows });
  const { result } = renderHook(() => useAffectedLessons(absence), { wrapper });
  await waitFor(() => expect(result.current.partial).toBe(false));
  expect(result.current.lessons).toEqual([earlier, regular]);
});

it("continues after an empty week across DST and excludes the midnight boundary", async () => {
  const next = {
    ...regular,
    scheduled_date: "2026-10-30",
    starts_at: "2026-10-30T08:00:00+01:00",
    ends_at: "2026-10-30T08:45:00+01:00",
  };
  const { wrapper, calls } = readTimetable({
    [schedule]: (query) => (query.get("date_from") === next.scheduled_date ? [next] : []),
  });
  const { result } = renderHook(
    () => useAffectedLessons({ ...absence, ends_at: "2026-10-31T00:00:00+01:00" }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.through).toBe("2026-10-29"));
  expect(result.current.partial).toBe(true);
  act(() => result.current.schedule.continuation.onLoad());
  await waitFor(() => expect(result.current.partial).toBe(false));
  expect(result.current.lessons).toEqual([next]);
  expect(result.current.through).toBe(next.scheduled_date);
  expect(
    calls.map(({ searchParams }) => [searchParams.get("date_from"), searchParams.get("date_to")]),
  ).toEqual([
    ["2026-10-23", "2026-10-30"],
    ["2026-10-30", "2026-10-31"],
  ]);
});

it.each([
  "extra_lessons",
  "unavailability",
] as const)("retains the first page when loading more %s fails and retries only the missing page", async (longer) => {
  let failed = false;
  const { wrapper, calls } = readTimetable({
    "/api/v1/timetable/substitution-work": (query) => {
      const offset = Number(query.get("offset"));
      const limit = Number(query.get("limit"));
      if (offset > 0 && !failed) {
        failed = true;
        return new Response(null, { status: 503 });
      }
      const count = (key: string) => (longer === key ? limit + 1 : 1);
      const page = (key: string) => Math.max(0, Math.min(limit, count(key) - offset));
      return {
        date_from: "2026-10-23",
        date_to: "2026-10-27",
        offset,
        limit,
        lessons: [],
        total_lessons: 0,
        total_extra_lessons: count("extra_lessons"),
        total_unavailability: count("unavailability"),
        extra_lessons: Array.from({ length: page("extra_lessons") }, (_, index) => ({
          ...extra,
          id: String(offset + index),
          allowed_actions: ["review" as const],
          unresolved_reasons: [],
        })),
        unavailability: Array.from({ length: page("unavailability") }, (_, index) => ({
          ...absence,
          kind: "teacher" as const,
          id: String(offset + index),
          resource_id: regular.teacher_id,
          resource_name: regular.teacher_name,
        })),
      } satisfies SubstitutionWorkSummary;
    },
  });
  const { result } = renderHook(() => useSubstitutionWork("2026-10-23", "2026-10-26"), { wrapper });
  await waitFor(() => expect(result.current.continuation.hasMore).toBe(true));
  const size = Number(mustExist(calls[0]).searchParams.get("limit"));
  expect(size).toBeGreaterThan(1);
  expect(mustExist(calls[0]).searchParams.get("date_to")).toBe("2026-10-27");
  act(() => result.current.continuation.onLoad());
  await waitFor(() => expect(result.current.continuation.failed).toBe(true));
  expect(result.current.data?.[longer]).toHaveLength(size);
  act(() => result.current.continuation.onLoad());
  await waitFor(() => expect(result.current.data?.[longer]).toHaveLength(size + 1));
  expect(result.current.continuation).toMatchObject({ failed: false, hasMore: false });
  expect(result.current.data?.[longer].at(-1)?.id).toBe(String(size));
  expect(calls.map((url) => Number(url.searchParams.get("offset")))).toEqual([0, size, size]);
});
