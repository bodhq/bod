export const sources = {
  unread: "communication",
  chats: "communication",
  events: "calendar",
  today: "calendar",
  marks: "grading",
  unpublished: "grading",
  tasks: "assignments",
  preparing: "assignments",
  todo: "assignments",
  surveys: "forms",
  respond: "forms",
  formDrafts: "forms",
  bookings: "reservations",
  mine: "reservations",
  lessons: "timetable",
  changes: "timetable",
  journal: "classbook",
  unsigned: "classbook",
  absent: "classbook",
  late: "classbook",
  classes: "school",
  unassigned: "school",
  rooms: "rooms",
  large: "rooms",
  seats: "rooms",
} as const;
export type Metric = keyof typeof sources;
export const displays = ["count", "list", "bars", "ring", "stacked"] as const;
export type Display = (typeof displays)[number];
export const periods = [7, 14, 30] as const;
export const largeRoomSeats = 30;

export interface Widget {
  id: Metric;
  display: Display;
  wide: boolean;
  days?: (typeof periods)[number];
}

export function readWidgets(input: unknown): Widget[] | null {
  if (!Array.isArray(input)) return null;
  const result: Widget[] = [];
  for (const item of input) {
    if (
      typeof item?.id !== "string" ||
      !Object.hasOwn(sources, item.id) ||
      result.some((w) => w.id === item.id)
    )
      continue;
    result.push({
      id: item.id,
      display: displays.find((mode) => mode === item.display) ?? "count",
      wide: item.wide === true,
      days: periods.find((days) => days === item.days),
    });
  }
  return result;
}

export function widgetCatalog(
  can: (permission: string) => boolean,
  modules: string[],
  personal: boolean,
  parent: boolean,
) {
  const active = (id: Metric) => {
    const source = sources[id];
    if (!modules.includes(source)) return false;
    switch (source) {
      case "communication":
        return can("communication.use");
      case "grading":
        return (
          can("grading.read") && (id === "marks" || can("grading.write") || can("grading.manage"))
        );
      case "assignments":
        return id === "preparing"
          ? can("assignments.write") || can("assignments.manage")
          : id === "todo"
            ? can("assignments.submit")
            : can("assignments.read") ||
              can("assignments.submit") ||
              can("assignments.write") ||
              can("assignments.manage");
      case "forms":
        return id === "respond"
          ? can("forms.respond")
          : id === "formDrafts"
            ? can("forms.write") || can("forms.manage")
            : true;
      case "calendar":
        return can("calendar.read") || can("calendar.manage");
      case "reservations":
        return can("reservations.use") || can("reservations.manage");
      case "school":
        return can("school.manage");
      case "rooms":
        return can("rooms.manage");
      case "timetable":
        return !parent && can("timetable.read");
      case "classbook":
        return (
          can("classbook.read") &&
          (id === "absent" || id === "late"
            ? personal && !parent
            : !personal && (can("classbook.write") || can("classbook.manage")))
        );
    }
  };
  return (Object.keys(sources) as Metric[]).filter(active);
}

export function defaultWidgets(available: Metric[], personal: boolean, teacher: boolean): Widget[] {
  const priority: Metric[] = personal
    ? ["marks", "todo", "events", "unread", "respond"]
    : teacher
      ? ["unread", "tasks", "events", "unsigned", "unpublished"]
      : ["events", "unread", "bookings", "changes", "tasks"];
  return [...new Set([...priority, ...available])]
    .filter((id) => available.includes(id))
    .slice(0, 3)
    .map((id) => ({
      id,
      display:
        id === "marks" || id === "events"
          ? "list"
          : id === "bookings"
            ? "ring"
            : id === "tasks"
              ? "stacked"
              : "count",
      wide: false,
    }));
}

export function moveWidget(items: Widget[], id: Metric, delta: number) {
  const index = items.findIndex((item) => item.id === id);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= items.length) return items;
  const result = items.slice();
  result.splice(to, 0, ...result.splice(index, 1));
  return result;
}

export function period(id: Metric) {
  if (["marks", "journal", "unsigned", "absent", "late"].includes(id)) return 30;
  if (["events", "bookings", "mine", "lessons", "changes", "tasks"].includes(id)) return 7;
  return undefined;
}

export function widgetTitleKey(id: Metric, parent: boolean) {
  return parent && id === "marks" ? "widget.familyMarks" : (`widget.${id}` as const);
}

export function widgetDays(id: Metric, days?: Widget["days"]) {
  return days ?? period(id) ?? periods[0];
}

export function widgetTitleValues(id: Metric, days?: Widget["days"]) {
  return { days: widgetDays(id, days), seats: largeRoomSeats };
}
