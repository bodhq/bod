import type {
  AssignmentOverview,
  EntryOverview,
  PublishedTemplate,
  VersionOverview,
} from "@bod/api-client/types.gen";

export type PermanentScope = "group" | "teacher" | "room" | "student";
export type PermanentContent = Pick<VersionOverview, "cycle_weeks" | "time_slots"> & {
  assignments: Pick<
    AssignmentOverview,
    | "teaching_assignment_id"
    | "group_id"
    | "group_name"
    | "teacher_id"
    | "teacher_name"
    | "subject_id"
    | "subject_name"
    | "subject_code"
  >[];
  entries: Pick<
    EntryOverview,
    | "id"
    | "teaching_assignment_id"
    | "cycle_week_id"
    | "day_of_week"
    | "time_slot_id"
    | "room_id"
    | "room_code"
    | "room_name"
  >[];
};

export function publishedContent(template: PublishedTemplate): PermanentContent {
  return {
    ...template,
    assignments: [
      ...new Map(template.entries.map((entry) => [entry.teaching_assignment_id, entry])).values(),
    ],
  };
}
export type PermanentLesson = {
  id: string;
  subjectId: string;
  subject: string;
  code: string;
  group: string;
  teacher: string;
  teacherId: string;
  room: string | null;
  weekCodes: string[];
};
export type PermanentSheet = {
  slots: VersionOverview["time_slots"];
  days: { position: number; cells: PermanentLesson[][] }[];
  subjects: { id: string; code: string; name: string }[];
  teachers: { id: string; name: string }[];
  weeks: VersionOverview["cycle_weeks"];
};

export function permanentChoices(overview: PermanentContent, scope: PermanentScope) {
  if (scope === "student") return [];
  const choices = new Map<string, string>();
  if (scope === "room") {
    for (const entry of overview.entries)
      if (entry.room_id)
        choices.set(entry.room_id, entry.room_code ?? entry.room_name ?? entry.room_id);
  } else {
    for (const assignment of overview.assignments)
      choices.set(
        scope === "group" ? assignment.group_id : assignment.teacher_id,
        scope === "group" ? assignment.group_name : assignment.teacher_name,
      );
  }
  return [...choices].map(([value, label]) => ({ value, label }));
}

// shodne hodiny odecteme napric tydny po jedne, odlisnosti si ponechaji oznaceni tydne
export function permanentSheet(
  overview: PermanentContent,
  scope: PermanentScope,
  entityId: string,
  weekId: string,
  groupIds: readonly string[] = [entityId],
  locale?: string,
): PermanentSheet {
  const slots = [...overview.time_slots].sort((a, b) => a.position - b.position);
  const weeks = [...overview.cycle_weeks]
    .sort((a, b) => a.position - b.position)
    .filter((week) => !weekId || week.id === weekId);
  const weekIds = new Set(weeks.map((week) => week.id));
  const assignments = new Map(overview.assignments.map((row) => [row.teaching_assignment_id, row]));
  const subjects = new Map<string, { id: string; code: string; name: string }>();
  const teachers = new Map<string, { id: string; name: string }>();
  const merged = new Map<string, { lesson: PermanentLesson; weeks: Set<string>; cell: string }[]>();
  let weekend = false;
  for (const entry of overview.entries) {
    const assignment = assignments.get(entry.teaching_assignment_id);
    if (!assignment || !weekIds.has(entry.cycle_week_id)) continue;
    if (
      scope === "student"
        ? false
        : scope === "group"
          ? !groupIds.includes(assignment.group_id)
          : (scope === "teacher" ? assignment.teacher_id : entry.room_id) !== entityId
    )
      continue;
    weekend ||= entry.day_of_week > 5;
    subjects.set(assignment.subject_id, {
      id: assignment.subject_id,
      code: assignment.subject_code,
      name: assignment.subject_name,
    });
    teachers.set(assignment.teacher_id, {
      id: assignment.teacher_id,
      name: assignment.teacher_name,
    });
    const cell = `${entry.day_of_week}:${entry.time_slot_id}`;
    const key = JSON.stringify([cell, entry.teaching_assignment_id, entry.room_id]);
    const matches = merged.get(key) ?? [];
    const match = matches.find((item) => !item.weeks.has(entry.cycle_week_id));
    if (match) match.weeks.add(entry.cycle_week_id);
    else
      matches.push({
        cell,
        weeks: new Set([entry.cycle_week_id]),
        lesson: {
          id: entry.id,
          subjectId: assignment.subject_id,
          subject: assignment.subject_name,
          code: assignment.subject_code,
          group: assignment.group_name,
          teacher: assignment.teacher_name,
          teacherId: assignment.teacher_id,
          room: entry.room_id ? (entry.room_code ?? entry.room_name) : null,
          weekCodes: [],
        },
      });
    merged.set(key, matches);
  }
  const cells = new Map<string, PermanentLesson[]>();
  for (const match of [...merged.values()].flat()) {
    const lessons = cells.get(match.cell) ?? [];
    lessons.push({
      ...match.lesson,
      weekCodes:
        match.weeks.size === weeks.length
          ? []
          : weeks.filter((week) => match.weeks.has(week.id)).map((week) => week.code),
    });
    cells.set(match.cell, lessons);
  }
  const compare = new Intl.Collator(locale, { numeric: true });
  for (const lessons of cells.values()) {
    if (lessons.length > 1) lessons.sort((a, b) => compare.compare(a.group, b.group));
  }
  return {
    slots,
    weeks,
    days: Array.from({ length: weekend ? 7 : 5 }, (_, day) => ({
      position: day + 1,
      cells: slots.map((slot) => cells.get(`${day + 1}:${slot.id}`) ?? []),
    })),
    subjects: [...subjects.values()].sort((a, b) => compare.compare(a.code, b.code)),
    teachers: [...teachers.values()],
  };
}
