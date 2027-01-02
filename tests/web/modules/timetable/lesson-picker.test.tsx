import type { LunchInterval, ScheduleLesson } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { LessonChoice } from "@modules/timetable/schedule/components/LessonChoice";
import {
  lunchPeriod,
  ScheduleLunch,
  scheduleLunchIntervals,
} from "@modules/timetable/schedule/components/ScheduleLunch";
import { scheduleQueries } from "@modules/timetable/schedule/queries";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});
const date = "2027-02-01";
const lunch: LunchInterval = {
  class_id: "c",
  class_name: "1.A",
  date,
  group_id: "g",
  group_name: "AJ",
  starts_at: "12:00:00",
  ends_at: "12:45:00",
  status: "found",
  preference_id: null,
};
it("combines only matching lunch intervals and separates teacher, class and group scope", () => {
  const rows: LunchInterval[] = [
    lunch,
    { ...lunch, group_name: "NJ", group_id: "h" },
    { ...lunch, teacher_id: "t", class_id: null, group_id: null, group_name: null },
    { ...lunch, status: "disabled" },
    { ...lunch, date: "2027-02-02" },
  ];
  expect(scheduleLunchIntervals(rows, date, "class:c")).toEqual([
    { ...lunch, group_name: "AJ, NJ" },
  ]);
  expect(scheduleLunchIntervals(rows, date, "group:g")).toEqual([lunch]);
  expect(scheduleLunchIntervals(rows, date, "teacher:t")).toEqual([rows[2]]);
  const view = render(
    <ScheduleLunch intervals={[lunch, { ...lunch, status: "missing", group_name: "NJ" }]} />,
  );
  expect(screen.getByText(/12:00.*12:45.*AJ/)).toBeVisible();
  expect(screen.getByText(/NJ/)).toBeVisible();
  view.rerender(<ScheduleLunch intervals={[]} />);
  expect(view.container).toBeEmptyDOMElement();
});
it("only fills one free grid period, preserving occupied slots and split lunches", () => {
  const periods = [
    { id: "1", start: "11:00", end: "11:45" },
    { id: "2", start: "12:00", end: "12:45" },
    { id: "3", start: "13:00", end: "13:45" },
  ];
  expect(lunchPeriod([lunch], periods, (p) => p.id !== "2")).toEqual(periods[1]);
  expect(lunchPeriod([lunch], periods, () => true)).toBeUndefined();
  expect(lunchPeriod([lunch, lunch], periods, () => false)).toBeUndefined();
  expect(lunchPeriod([lunch], periods, (p) => p.id === "3")).toBeUndefined();
});
it("clears a cancelled lesson and offers only replacements in the requested group and subject", async () => {
  const starts_at = date + "T08:00:00Z",
    ends_at = date + "T08:45:00Z";
  const row: ScheduleLesson = {
    starts_at,
    ends_at,
    original_starts_at: starts_at,
    original_ends_at: ends_at,
    group_id: "g",
    group_name: "1.A",
    teacher_id: "t",
    original_teacher_id: "t",
    teacher_name: "Anna",
    subject_id: "s",
    subject_code: "MAT",
    subject_name: "Matematika",
    scheduled_date: date,
    room_code: null,
    room_id: null,
    original_room_id: null,
    room_name: null,
    lesson_occurrence_id: null,
    change_type: null,
    timetable_entry_id: "valid",
    timetable_version_id: "v",
    unresolved_reasons: [],
  };
  const cancelled = {
    ...row,
    change_type: "cancelled" as const,
    timetable_entry_id: "cancelled",
    subject_name: "Zrušeno",
  };
  useAuthStore.setState({
    user: { id: "u", permissions: ["timetable.read", "timetable.substitute"] } as User,
  });
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(scheduleQueries.week(date, "2027-02-02").queryKey, [
    cancelled,
    row,
    { ...row, group_id: "h", timetable_entry_id: "wrong", subject_name: "Jiná skupina" },
  ]);
  const change = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <LessonChoice groupIds={["g"]} subjectId="s" value={cancelled} onChange={change} />
    </QueryClientProvider>,
  );
  expect(change).toHaveBeenCalledWith(null);
  await chooseOption(screen.getByRole("combobox", { name: "Hodina" }), /Matematika/);
  expect(change).toHaveBeenLastCalledWith(row);
});
