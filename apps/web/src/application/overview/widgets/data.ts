import {
  assignmentsApiV1AssignmentsGet,
  conversationsApiV1CommunicationConversationsGet,
  eventsApiV1SchoolCalendarEventsGet,
  formsApiV1FormsGet,
  gradesApiV1GradingGradesGet,
  listClassesApiV1SchoolClassesGet,
  listRoomsApiV1RoomsGet,
  myAttendanceApiV1ClassbookMyAttendanceGet,
  myLessonsApiV1ClassbookMyLessonsGet,
  reservationsApiV1ReservationsGet,
  scheduleApiV1TimetableScheduleGet,
} from "@bod/api-client/sdk.gen";
import {
  addDays,
  apiClient,
  apiData,
  dateLabel,
  PAGE_SIZE,
  schoolDay,
  schoolInstant,
} from "@bod/core";

import { largeRoomSeats, type Metric, sources, widgetDays } from "./catalog";

// At most four background requests per feed, shared across widgets.
export const sampleLimit = 4 * PAGE_SIZE;

export type Entry = {
  key: string;
  query?: string;
  title: string;
  group: string;
  detail?: string;
  value?: string;
  quantity?: number;
};

type Data = Partial<Record<Metric, Entry[]>>;
const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b);

const dated = (key: string, title: string, instant: string, detail?: string | null): Entry => ({
  key,
  title,
  group: dateLabel(schoolDay(instant)),
  detail: join(dateLabel(instant, true), detail),
});

export function feedFor(id: Metric) {
  if (id === "marks" || id === "unpublished") return id;
  if (id === "absent" || id === "late") return "attendance";
  return sources[id];
}

// Bound background requests. A partial sample must never look like an exact total.
export async function widgetData(
  id: Metric,
  day: string,
  person: string,
  teacher: boolean,
  signal: AbortSignal,
  days: number = widgetDays(id),
) {
  let partial = false;
  async function pages<T>(get: (query: { limit: number; offset: number }) => Promise<T[]>) {
    const rows: T[] = [];
    for (let offset = 0; offset < sampleLimit; offset += PAGE_SIZE) {
      signal.throwIfAborted();
      const page = await get({ limit: PAGE_SIZE, offset });
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
    partial = true;
    return rows;
  }
  const opts = { client: apiClient, signal };
  const range = {
    date_from: schoolInstant(`${day}T00:00`),
    date_to: schoolInstant(`${addDays(day, days)}T00:00`),
  };
  const recent = { date_from: addDays(day, 1 - days), date_to: addDays(day, 1) };
  const data: Data = {};
  switch (feedFor(id)) {
    case "communication": {
      const rows = await pages(async (query) =>
        apiData(await conversationsApiV1CommunicationConversationsGet({ ...opts, query })),
      );
      const chats = rows.map((r) => ({
        ...dated(r.id, r.display_title || r.title || "—", r.last_activity_at ?? r.created_at),
        query: new URLSearchParams({
          conversation: r.id,
          pane: r.channel ? "teams" : "chats",
          panel: "closed",
        }).toString(),
        value: String(r.unread_count ?? 0),
      }));
      data.chats = chats;
      data.unread = chats
        .filter((r) => Number(r.value) > 0)
        .sort((a, b) => Number(b.value) - Number(a.value));
      break;
    }
    case "calendar": {
      const events = await pages(async (page) =>
        apiData(
          await eventsApiV1SchoolCalendarEventsGet({ ...opts, query: { ...range, ...page } }),
        ),
      );
      const active = events
        .filter((e) => e.status === "active")
        .sort((a, b) => byTime(a.starts_at, b.starts_at));
      const entry = (e: (typeof events)[number]) => ({
        ...dated(e.occurrence_id ?? e.id, e.title, e.starts_at, e.location),
        query: new URLSearchParams({
          eventDay: schoolDay(e.starts_at),
          month: `${schoolDay(e.starts_at).slice(0, 7)}-01`,
        }).toString(),
        detail: join(dateLabel(e.starts_at, !e.all_day), e.location),
      });
      data.events = active.map(entry);
      data.today = active.filter((e) => schoolDay(e.starts_at) <= day).map(entry);
      break;
    }
    case "reservations": {
      const rows = await pages(async (page) =>
        apiData(
          await reservationsApiV1ReservationsGet({
            ...opts,
            query: { ...range, ...page, status: "active" },
          }),
        ),
      );
      rows.sort((a, b) => byTime(a.starts_at, b.starts_at));
      const entry = (r: (typeof rows)[number]) => ({
        ...dated(
          r.id,
          r.resource_name || r.purpose,
          r.starts_at,
          r.resource_name ? r.purpose : null,
        ),
        group: r.resource_name || dateLabel(schoolDay(r.starts_at)),
      });
      data.bookings = rows.map(entry);
      data.mine = rows.filter((r) => r.reserved_by === person).map(entry);
      break;
    }
    case "marks":
    case "unpublished": {
      const rows = await pages(async (page) =>
        apiData(
          await gradesApiV1GradingGradesGet({
            ...opts,
            query: { ...page, status: id === "marks" ? "published" : "draft" },
          }),
        ),
      );
      data[id] = rows
        .filter((r) => id !== "marks" || (r.graded_on >= recent.date_from && r.graded_on <= day))
        .map((r) => ({
          key: r.id,
          title: join(r.subject_name, r.assessment_title) || dateLabel(r.graded_on),
          detail: join(
            r.student_id === person ? undefined : r.student_name,
            r.group_name,
            dateLabel(r.graded_on),
          ),
          group: r.subject_name || r.group_name || "—",
          value: r.value,
        }));
      break;
    }
    case "assignments": {
      const rows = await pages(async (query) =>
        apiData(await assignmentsApiV1AssignmentsGet({ ...opts, query })),
      );
      rows.sort((a, b) => byTime(a.due_at, b.due_at));
      const entry = (r: (typeof rows)[number]) => ({
        ...dated(r.id, r.title, r.due_at, join(r.group_name, r.subject_name)),
        group: r.group_name || r.subject_name || dateLabel(schoolDay(r.due_at)),
      });
      const active = rows.filter((r) => r.status === "published");
      data.tasks = active
        .filter((r) => schoolDay(r.due_at) >= day && schoolDay(r.due_at) < addDays(day, days))
        .map(entry);
      data.preparing = rows.filter((r) => r.status === "draft").map(entry);
      data.todo = active
        .filter(
          (r) => r.can_submit && !["submitted", "reviewed"].includes(r.own_workflow_state ?? ""),
        )
        .map(entry);
      break;
    }
    case "forms": {
      const rows = await pages(async (query) =>
        apiData(await formsApiV1FormsGet({ ...opts, query })),
      );
      rows.sort((a, b) => byTime(a.due_at, b.due_at));
      const entry = (r: (typeof rows)[number]) => dated(r.id, r.title, r.due_at, r.author_name);
      data.respond = rows.filter((r) => r.can_respond && !r.has_responded).map(entry);
      data.surveys = rows.filter((r) => r.status === "published").map(entry);
      data.formDrafts = rows.filter((r) => r.status === "draft").map(entry);
      break;
    }
    case "timetable": {
      const rows = apiData(
        await scheduleApiV1TimetableScheduleGet({
          ...opts,
          query: { date_from: day, date_to: addDays(day, days), include_cancelled: true },
        }),
      );
      const planned = rows
        .filter(
          (r) => (!teacher || r.teacher_id === person) && r.scheduled_date < addDays(day, days),
        )
        .sort((a, b) => byTime(a.starts_at, b.starts_at));
      const entry = (r: (typeof rows)[number]) =>
        dated(
          [r.timetable_entry_id, r.scheduled_date, r.starts_at].join("-"),
          r.subject_name,
          r.starts_at,
          join(r.group_name, r.room_code),
        );
      data.lessons = planned.filter((r) => r.change_type !== "cancelled").map(entry);
      data.changes = planned.filter((r) => r.change_type).map(entry);
      break;
    }
    case "classbook": {
      const rows = await pages(async (page) =>
        apiData(
          await myLessonsApiV1ClassbookMyLessonsGet({ ...opts, query: { ...recent, ...page } }),
        ),
      );
      const lessons = rows
        .filter((r) => !teacher || r.actual_teacher_id === person)
        .sort((a, b) => byTime(b.starts_at, a.starts_at));
      const entry = (r: (typeof rows)[number]) => ({
        ...dated(r.id, join(r.group_name, r.subject_name), r.starts_at, r.topic),
        group: r.group_name,
      });
      data.journal = lessons.filter((r) => r.status === "signed").map(entry);
      data.unsigned = lessons.filter((r) => r.status === "draft").map(entry);
      break;
    }
    case "attendance": {
      const rows = await pages(async (page) =>
        apiData(
          await myAttendanceApiV1ClassbookMyAttendanceGet({
            ...opts,
            query: { ...recent, ...page, student_id: person },
          }),
        ),
      );
      rows.sort((a, b) => byTime(b.recorded_at, a.recorded_at));
      const entry = (r: (typeof rows)[number]) => ({
        key: r.id,
        title: dateLabel(r.recorded_at, true),
        group: dateLabel(schoolDay(r.recorded_at)),
        value: r.late_minutes ? `${String(r.late_minutes)} min` : undefined,
      });
      data.absent = rows.filter((r) => r.status === "absent").map(entry);
      data.late = rows.filter((r) => r.status === "late").map(entry);
      break;
    }
    case "school": {
      const rows = await pages(async (query) =>
        apiData(await listClassesApiV1SchoolClassesGet({ ...opts, query })),
      );
      const entry = (r: (typeof rows)[number]) => ({
        key: r.id,
        title: r.name,
        group: r.grade_level ? String(r.grade_level) : "—",
      });
      data.classes = rows.map(entry);
      data.unassigned = rows.filter((r) => !r.class_teacher_id).map(entry);
      break;
    }
    case "rooms": {
      const rows = await pages(async (query) =>
        apiData(await listRoomsApiV1RoomsGet({ ...opts, query })),
      );
      const rooms = rows.filter((r) => r.is_active).sort((a, b) => b.capacity - a.capacity);
      const entry = (r: (typeof rows)[number]) => ({
        key: r.id,
        title: r.code,
        detail: r.name ?? undefined,
        group: r.room_type_code,
        value: String(r.capacity),
      });
      data.rooms = rooms.map(entry);
      data.seats = rooms.map((room) => ({ ...entry(room), quantity: room.capacity }));
      data.large = rooms.filter((r) => r.capacity >= largeRoomSeats).map(entry);
      break;
    }
  }
  return { data, partial };
}

export function buckets(rows: Entry[]) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.group, (totals.get(row.group) ?? 0) + (row.quantity ?? 1));
  return [...totals].sort((a, b) => b[1] - a[1]);
}
