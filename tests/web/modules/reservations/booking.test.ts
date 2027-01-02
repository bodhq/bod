import type { SeriesPreview } from "@bod/api-client";

import { schoolTimeZone, setSchoolTimeZone } from "@core/time/school";
import { bookingInterval, matchesSeries } from "@modules/reservations/booking/model";
import { afterEach, expect, it } from "vitest";

import { mustExist } from "../../must-exist";

const original = schoolTimeZone();
afterEach(() => setSchoolTimeZone(original));

it("computes real elapsed time across a spring clock change", () => {
  setSchoolTimeZone("Europe/Prague");
  expect(bookingInterval("2026-03-29T01:30", "2026-03-29T03:30")).toEqual({
    starts_at: "2026-03-29T00:30:00.000Z",
    ends_at: "2026-03-29T01:30:00.000Z",
  });
  expect(bookingInterval("2026-03-29T02:30", "2026-03-29T03:30")).toBeNull();
  setSchoolTimeZone("UTC");
  expect(bookingInterval("2026-03-29T02:30", "2026-03-29T03:30")?.starts_at).toBe(
    "2026-03-29T02:30:00.000Z",
  );
});

it("accepts exactly 31 days and rejects invalid, empty, reversed and longer periods", () => {
  const start = "2026-01-01T10:00";
  setSchoolTimeZone("UTC");
  expect(bookingInterval(start, "2026-02-01T10:00")).not.toBeNull();
  for (const end of [
    "",
    start,
    "invalid",
    "2025-12-31T23:59",
    "2026-02-01T10:01",
    "2026-02-30T12:00",
  ])
    expect(bookingInterval(start, end)).toBeNull();
});

it("keeps local lesson times across the spring clock change and checks each excluded date", () => {
  setSchoolTimeZone("Europe/Prague");
  const input = {
    resource_id: "room",
    timezone: "Europe/Prague",
    quantity: 1,
    purpose: "Výuka",
    starts_at: "2026-03-23T08:00:00Z",
    ends_at: "2026-03-23T08:45:00Z",
    repeat_count: 3,
    excluded_dates: ["2026-04-06"],
  };
  const entry = {
    position: 0,
    local_date: "2026-03-23",
    starts_at: input.starts_at,
    ends_at: input.ends_at,
    status: "available" as const,
    available_quantity: 1,
    verified: true,
    reasons: [],
  };
  const next = {
    ...entry,
    position: 1,
    local_date: "2026-03-30",
    starts_at: "2026-03-30T07:00:00Z",
    ends_at: "2026-03-30T07:45:00Z",
  };
  const preview: SeriesPreview = {
    ...input,
    resource_name: "D201",
    blockers: [],
    confirmation_available: true,
    preview_revision: "revision",
    created_count: 2,
    excluded_count: 1,
    entries: [
      entry,
      next,
      {
        ...entry,
        position: 2,
        local_date: "2026-04-06",
        status: "excluded",
        verified: false,
        starts_at: null,
        ends_at: null,
        available_quantity: null,
      },
    ],
  };
  expect(matchesSeries(input, preview)).toBe(true);
  expect(matchesSeries({ ...input, excluded_dates: [next.local_date] }, preview)).toBe(false);
  for (const change of [
    { position: 0 },
    { local_date: entry.local_date },
    { starts_at: "2026-03-30T08:00:00Z" },
    { ends_at: null },
    { verified: false },
    { available_quantity: 0 },
  ]) {
    expect(
      matchesSeries(input, {
        ...preview,
        entries: [entry, { ...next, ...change }, mustExist(preview.entries[2])],
      }),
    ).toBe(false);
  }
});
