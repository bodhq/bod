import {
  BookUser,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  SlidersHorizontal,
} from "lucide-react";

export const timetableViews = [
  {
    id: "schedule",
    titleKey: "schedule.label",
    icon: CalendarDays,
    permissions: ["timetable.read"],
  },
  {
    id: "manage",
    titleKey: "navigation.prepare",
    icon: SlidersHorizontal,
    permissions: ["timetable.edit"],
  },
  {
    id: "changes",
    titleKey: "navigation.changes",
    icon: CalendarClock,
    permissions: [
      "timetable.substitute",
      "timetable.edit",
      "timetable.extra.request",
      "timetable.extra.review",
    ],
  },
] as const;

export const dailySections = [
  {
    id: "lessons",
    titleKey: "daily.lessons",
    icon: CalendarClock,
    permissions: ["timetable.substitute"],
  },
  {
    id: "extra",
    titleKey: "extra.title",
    icon: CalendarDays,
    permissions: ["timetable.extra.request", "timetable.extra.review"],
  },
  {
    id: "requests",
    titleKey: "substitute.proposals",
    icon: ClipboardCheck,
    permissions: ["timetable.substitute"],
  },
  {
    id: "nextYear",
    titleKey: "assignmentRequests.nextYear",
    icon: BookUser,
    permissions: ["timetable.assignment.request"],
  },
  {
    id: "absences",
    titleKey: "daily.absences",
    icon: CalendarOff,
    permissions: ["timetable.edit", "timetable.substitute"],
  },
  {
    id: "calendar",
    titleKey: "eventImpact.title",
    icon: CalendarCheck2,
    permissions: ["timetable.edit", "timetable.substitute"],
  },
] as const;

export const availableTimetableItem = (
  item: { id?: string; permissions: readonly string[] },
  can: (permission: string) => boolean,
  ownRequests = false,
) =>
  (item.id !== "nextYear" || personalRequests(can, ownRequests)) &&
  (item.id !== "calendar" || can("calendar.write") || can("calendar.manage")) &&
  (item.permissions.some(can) ||
    (ownRequests && (item.id === "changes" || item.id === "requests")));

export const personalRequests = (can: (permission: string) => boolean, ownRequests: boolean) =>
  ownRequests && !can("timetable.substitute") && !can("timetable.edit");

export function dailySection(
  requested: string,
  can: (permission: string) => boolean,
  ownRequests = false,
) {
  const allowed = dailySections.filter((item) => availableTimetableItem(item, can, ownRequests));
  return allowed.find((item) => item.id === requested)?.id ?? allowed[0]?.id ?? "lessons";
}

export function timetableMode(
  view: string,
  can: (permission: string) => boolean,
  params?: URLSearchParams,
  ownRequests = false,
) {
  const legacyChanges =
    params?.get("step") === "changes" ||
    ["lesson_occurrences", "lesson_changes", "teacher_unavailability"].includes(
      params?.get("evidence") ?? "",
    );
  const requested = timetableViews.find((item) => item.id === (legacyChanges ? "changes" : view));
  if (requested && availableTimetableItem(requested, can, ownRequests)) return requested.id;
  if (can("timetable.substitute") && !can("timetable.edit")) return "changes";
  return timetableViews.find((item) => availableTimetableItem(item, can))?.id ?? "schedule";
}
