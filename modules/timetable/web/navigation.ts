export function timetableMode(view: string, can: (permission: string) => boolean) {
  const read = can("timetable.read");
  const manage = can("timetable.edit") || can("timetable.substitute");
  if (((view === "schedule" || !view) && read) || !manage) return "schedule";
  return view === "changes" && can("timetable.substitute") ? "changes" : "manage";
}
