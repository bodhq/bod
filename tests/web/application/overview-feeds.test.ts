import "@application/i18n";
import {
  largeRoomSeats,
  type Metric,
  sources,
  widgetTitleValues,
} from "@application/overview/widgets/catalog";
import { buckets, feedFor, sampleLimit, widgetData } from "@application/overview/widgets/data";
import { apiClient } from "@core/api/client";
import { PAGE_SIZE } from "@core/api/pagination";
import { schoolTimeZone, setSchoolTimeZone } from "@core/time/school";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mustExist } from "../must-exist";

const original = apiClient.getConfig().baseUrl;
const originalZone = schoolTimeZone();
beforeEach(() => setSchoolTimeZone("Europe/Prague"));
afterEach(() => {
  setSchoolTimeZone(originalZone);
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

function serve(page: (query: URLSearchParams) => unknown) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    calls.push(url);
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const rows = page(url.searchParams);
    return rows instanceof Response ? rows : Response.json(rows);
  });
  return calls;
}

const day = "2026-03-29";
const start = "2026-03-29T06:00:00Z";
const later = "2026-03-29T22:30:00Z";
const lesson = { scheduled_date: day, starts_at: start, teacher_id: "me", subject_name: "AJ" };
const task = { status: "published", can_submit: true, due_at: start, title: "Test" };
const room = { is_active: true, room_type_code: "lab", capacity: largeRoomSeats };
const cases = {
  communication: {
    path: "communication/conversations",
    rows: [
      { id: "read", created_at: start },
      { id: "dm", created_at: start, unread_count: 2 },
      { id: "team", channel: true, last_activity_at: later, unread_count: 10 },
    ],
    expected: { unread: ["team", "dm"], chats: ["read", "dm", "team"] },
  },
  calendar: {
    path: "school-calendar/events",
    rows: [
      { id: "tomorrow", starts_at: later, status: "active" },
      { id: "cancelled", starts_at: start, status: "cancelled" },
      { id: "series", occurrence_id: "today", starts_at: start, status: "active" },
    ],
    expected: { events: ["today", "tomorrow"], today: ["today"] },
  },
  reservations: {
    path: "reservations",
    rows: [
      { id: "other", reserved_by: "other", starts_at: later, purpose: "Test" },
      { id: "own", reserved_by: "me", starts_at: start, resource_name: "D201" },
    ],
    expected: { bookings: ["own", "other"], mine: ["own"] },
  },
  marks: {
    path: "grading/grades",
    rows: [
      { id: "old", graded_on: "2026-03-22" },
      { id: "first", graded_on: "2026-03-23" },
      { id: "last", graded_on: day },
      { id: "future", graded_on: "2026-03-30" },
    ],
    expected: { marks: ["first", "last"] },
  },
  unpublished: {
    path: "grading/grades",
    rows: [{ id: "draft", graded_on: "2025-12-01" }],
    expected: { unpublished: ["draft"] },
  },
  assignments: {
    path: "assignments",
    rows: [
      { ...task, id: "sent", own_workflow_state: "submitted", due_at: later },
      { ...task, id: "work" },
      { ...task, id: "draft", status: "draft" },
      { ...task, id: "outside", due_at: "2026-04-04T22:00:00Z", can_submit: false },
    ],
    expected: { tasks: ["work", "sent"], preparing: ["draft"], todo: ["work"] },
  },
  forms: {
    path: "forms",
    rows: [
      { ...task, id: "done", can_respond: true, has_responded: true },
      { ...task, id: "open", can_respond: true },
      { ...task, id: "hidden", status: "draft" },
    ],
    expected: { surveys: ["done", "open"], respond: ["open"], formDrafts: ["hidden"] },
  },
  timetable: {
    path: "timetable/schedule",
    rows: [
      { ...lesson, timetable_entry_id: "other", teacher_id: "other" },
      { ...lesson, timetable_entry_id: "moved", change_type: "room_change" },
      { ...lesson, timetable_entry_id: "off", change_type: "cancelled" },
    ],
    expected: {
      lessons: [`moved-${day}-${start}`],
      changes: [`moved-${day}-${start}`, `off-${day}-${start}`],
    },
  },
  classbook: {
    path: "classbook/my-lessons",
    rows: [
      { ...lesson, id: "other", actual_teacher_id: "other", status: "draft" },
      { ...lesson, id: "signed", actual_teacher_id: "me", status: "signed" },
      { ...lesson, id: "draft", actual_teacher_id: "me", status: "draft" },
    ],
    expected: { journal: ["signed"], unsigned: ["draft"] },
  },
  attendance: {
    path: "classbook/my-attendance",
    rows: [
      { id: "present", recorded_at: start, status: "present" },
      { id: "absent", recorded_at: start, status: "absent" },
      { id: "late", recorded_at: start, status: "late", late_minutes: 8 },
    ],
    expected: { absent: ["absent"], late: ["late"] },
  },
  school: {
    path: "school/classes",
    rows: [{ id: "A", class_teacher_id: "teacher" }, { id: "B" }],
    expected: { classes: ["A", "B"], unassigned: ["B"] },
  },
  rooms: {
    path: "rooms",
    rows: [
      { ...room, id: "small", capacity: largeRoomSeats - 1 },
      { ...room, id: "closed", is_active: false },
      { ...room, id: "large" },
    ],
    expected: { rooms: ["large", "small"], large: ["large"], seats: ["large", "small"] },
  },
} satisfies Record<
  ReturnType<typeof feedFor>,
  {
    path: string;
    rows: object[];
    expected: Partial<Record<Metric, string[]>>;
  }
>;

// Each widget can be the first subscriber to its shared React Query cache entry.
it.each(Object.keys(sources) as Metric[])("loads the complete shared feed from %s", async (id) => {
  const feed = feedFor(id);
  const { path, rows, expected } = cases[feed];
  const calls = serve(() => rows);
  const { data, partial } = await widgetData(id, day, "me", true, new AbortController().signal, 7);
  expect(calls.map((url) => url.pathname)).toEqual([`/api/v1/${path}`]);
  expect(partial).toBe(false);
  expect(data[id]).toBeDefined();
  expect(
    Object.fromEntries(
      Object.entries(data).map(([key, entries]) => [key, entries.map((entry) => entry.key)]),
    ),
  ).toEqual(expected);
  const query = Object.fromEntries(mustExist(calls[0]).searchParams);
  if (feed === "calendar" || feed === "reservations") {
    // Seven local days across the spring clock change span only 167 hours.
    expect(query).toMatchObject({
      date_from: "2026-03-28T23:00:00.000Z",
      date_to: "2026-04-04T22:00:00.000Z",
    });
  }
  if (feed === "reservations") expect(query.status).toBe("active");
  if (feed === "marks") expect(query.status).toBe("published");
  if (feed === "unpublished") expect(query.status).toBe("draft");
  if (feed === "attendance") {
    expect(query).toMatchObject({
      student_id: "me",
      date_from: "2026-03-23",
      date_to: "2026-03-30",
    });
    expect(data.late?.[0]?.value).toBe("8 min");
  }
  if (feed === "communication") {
    expect(data.unread?.map((row) => new URLSearchParams(row.query).get("pane"))).toEqual([
      "teams",
      "chats",
    ]);
  }
  if (feed === "rooms") {
    expect(buckets(mustExist(data.seats))).toEqual([
      ["lab", 2 * widgetTitleValues("large").seats - 1],
    ]);
    expect(buckets(mustExist(data.rooms))).toEqual([["lab", 2]]);
  }
});

it.each(["events", "bookings"] as const)("uses the school's timezone for %s", async (id) => {
  const calls = serve(() => []);
  const signal = new AbortController().signal;
  for (const zone of ["Europe/Prague", "America/New_York"]) {
    setSchoolTimeZone(zone);
    await widgetData(id, day, "me", false, signal, 14);
  }
  expect(
    calls.map(({ searchParams }) => [searchParams.get("date_from"), searchParams.get("date_to")]),
  ).toEqual([
    ["2026-03-28T23:00:00.000Z", "2026-04-11T22:00:00.000Z"],
    ["2026-03-29T04:00:00.000Z", "2026-04-12T04:00:00.000Z"],
  ]);
});

it.each([
  PAGE_SIZE + 1,
  sampleLimit,
  sampleLimit + 1,
])("bounds background requests and marks a potentially incomplete sample of %i classes", async (count) => {
  const rows = Array.from({ length: count }, (_, id) => ({ id: String(id) }));
  const calls = serve((query) => {
    const offset = Number(query.get("offset"));
    return rows.slice(offset, offset + Number(query.get("limit")));
  });
  const result = await widgetData("classes", day, "me", false, new AbortController().signal);
  expect(result.partial).toBe(count >= sampleLimit);
  expect(result.data.classes?.map((r) => r.key)).toEqual(
    rows.slice(0, sampleLimit).map((r) => r.id),
  );
  expect(calls).toHaveLength(Math.min(4, Math.ceil(count / PAGE_SIZE)));
});

it("rejects a failed continuation instead of reporting the first page as a total", async () => {
  const calls = serve((query) =>
    query.get("offset") === "0"
      ? Array.from({ length: PAGE_SIZE }, (_, id) => ({ id: String(id) }))
      : new Response(null, { status: 503 }),
  );
  await expect(
    widgetData("classes", day, "me", false, new AbortController().signal),
  ).rejects.toThrow();
  expect(calls).toHaveLength(2);
});
