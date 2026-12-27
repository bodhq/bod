import { schoolTimeZone, setSchoolTimeZone } from "@core/time/school";
import { bookingInterval } from "@modules/reservations/booking/model";
import { afterEach, expect, it } from "vitest";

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
