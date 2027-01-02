import type { LunchInterval } from "@bod/api-client";

import "@modules/timetable/i18n";
import {
  lunchPeriod,
  ScheduleLunch,
  scheduleLunchIntervals,
} from "@modules/timetable/schedule/components/ScheduleLunch";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { render } from "../../render";

afterEach(cleanup);
const day = "2026-09-10";
const lunch: LunchInterval = {
  class_id: "c",
  class_name: "1.A",
  date: day,
  starts_at: "12:00:00",
  ends_at: "12:45:00",
  group_id: "g",
  group_name: "AJ",
  preference_id: null,
  status: "found",
  timetable_version_id: "v",
  timezone: "Europe/Prague",
};

it("merges identical class breaks without leaking teachers or disabled preferences into the pupil view", () => {
  const second = { ...lunch, group_id: "h", group_name: "NJ" };
  const teacher = { ...lunch, teacher_id: "t", class_id: null, group_id: null, group_name: null };
  const rows: LunchInterval[] = [
    lunch,
    second,
    lunch,
    teacher,
    { ...lunch, status: "disabled" },
    { ...lunch, date: "2026-09-11", status: "missing" },
  ];
  for (const scope of ["class:c", ""])
    expect(scheduleLunchIntervals(rows, day, scope)).toEqual([{ ...lunch, group_name: "AJ, NJ" }]);
  expect(scheduleLunchIntervals(rows, day, "group:h")).toEqual([second]);
  expect(scheduleLunchIntervals(rows, day, "teacher:t")).toEqual([teacher]);
  expect(scheduleLunchIntervals(rows, day, "teacher:other")).toEqual([]);
});

it("reserves only an unoccupied unambiguous period between lessons", () => {
  const periods = [
    { id: "1", start: "11:00", end: "11:45" },
    { id: "2", start: "12:00", end: "12:45" },
    { id: "3", start: "13:00", end: "13:45" },
  ];
  const occupied = ({ id }: { id: string }) => id !== "2";
  expect(lunchPeriod([lunch], periods, occupied)).toEqual(periods[1]);
  expect(lunchPeriod([lunch], periods, () => true)).toBeUndefined();
  expect(lunchPeriod([lunch], periods.slice(1), occupied)).toBeUndefined();
  expect(lunchPeriod([lunch], periods.slice(0, 2), occupied)).toBeUndefined();
  expect(lunchPeriod([{ ...lunch, ends_at: "13:45" }], periods, occupied)).toBeUndefined();
  expect(lunchPeriod([lunch, lunch], periods, occupied)).toBeUndefined();
});

it("distinguishes missing and unverifiable lunches by group", () => {
  const view = render(
    <ScheduleLunch
      intervals={[
        lunch,
        { ...lunch, status: "invalid", group_name: "NJ" },
        { ...lunch, status: "missing", group_name: "FJ" },
      ]}
    />,
  );
  for (const label of [
    "Oběd 12:00–12:45 (AJ)",
    "Oběd nelze ověřit (NJ)",
    "Oběd nemá volný interval (FJ)",
  ])
    expect(screen.getByText(label)).toBeVisible();
  view.rerender(<ScheduleLunch intervals={[]} />);
  expect(view.container).toBeEmptyDOMElement();
});
