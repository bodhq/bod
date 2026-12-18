import type { Row } from "@bod/core";

import { type GroupContext, groupMembers, sharedStudents } from "@bod/school";

export interface PlanningContext extends GroupContext {
  versionId?: string;
  slots: Row[];
  rooms: Row[];
}

export function slotsOverlap(a: unknown, b: unknown, slots: Row[]) {
  if (a === b) return true;
  const left = slots.find((row) => row.id === a);
  const right = slots.find((row) => row.id === b);
  return (
    !!left &&
    !!right &&
    String(left.start_time) < String(right.end_time) &&
    String(right.start_time) < String(left.end_time)
  );
}

export type PlacementIssue = {
  code:
    | "assignment_missing"
    | "teacher_busy"
    | "group_busy"
    | "students_overlap"
    | "room_busy"
    | "room_type"
    | "room_inactive"
    | "room_capacity";
  entry?: Row;
  assignment?: Row;
  slot?: Row;
  count?: number;
  capacity?: number;
};

function overlappingEntries(entry: Row, entries: Row[], slots: Row[]) {
  return entries.filter(
    (other) =>
      other.id !== entry.id &&
      other.cycle_week_id === entry.cycle_week_id &&
      Number(other.day_of_week) === Number(entry.day_of_week) &&
      slotsOverlap(other.time_slot_id, entry.time_slot_id, slots),
  );
}

function peakGroupSize(groupId: unknown, context: PlanningContext) {
  // kapacitu pocitame z nejvyssiho soubezneho clenstvi, ne ze souctu za cely rok
  const start = (row: Row) => String(row.valid_from ?? "0000-01-01");
  const end = (row: Row) => String(row.valid_to ?? "9999-12-31");
  const members = groupMembers(groupId, context);
  const dates = [
    context.from,
    ...members.map(start).filter((day) => context.from <= day && day < context.to),
  ];
  return Math.max(
    0,
    ...dates.map(
      (day) =>
        new Set(
          members.filter((row) => start(row) <= day && day < end(row)).map((row) => row.student_id),
        ).size,
    ),
  );
}

function roomRequirements(room: Row, assignment: Row, size: number | null): PlacementIssue[] {
  const issues: PlacementIssue[] = [];
  if (
    assignment.required_room_type_code &&
    room.room_type_code !== assignment.required_room_type_code
  )
    issues.push({ code: "room_type" });
  if (room.is_active === false) issues.push({ code: "room_inactive" });
  if (size !== null && size > Number(room.capacity))
    issues.push({ code: "room_capacity", capacity: Number(room.capacity), count: size });
  return issues;
}

export function placementRoomOptions(
  entry: Row,
  entries: Row[],
  assignments: Row[],
  context: PlanningContext,
) {
  const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
  const size =
    assignment && context.membershipAvailable ? peakGroupSize(assignment.group_id, context) : null;
  const busyRooms = new Set(
    overlappingEntries(entry, entries, context.slots).map((other) => other.room_id),
  );
  return context.rooms.map((room) => ({
    room,
    issues: [
      ...roomRequirements(room, assignment ?? {}, size),
      ...(busyRooms.has(room.id) ? [{ code: "room_busy" } satisfies PlacementIssue] : []),
    ],
  }));
}

export function placementIssues(
  entry: Row,
  entries: Row[],
  assignments: Row[],
  context: PlanningContext,
) {
  const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
  if (!assignment) return [{ code: "assignment_missing" } satisfies PlacementIssue];
  const issues: PlacementIssue[] = [];
  for (const other of overlappingEntries(entry, entries, context.slots)) {
    const paired = assignments.find((row) => row.id === other.teaching_assignment_id);
    const detail = {
      entry: other,
      assignment: paired,
      slot: context.slots.find((row) => row.id === other.time_slot_id),
    };
    if (paired?.teacher_id && paired.teacher_id === assignment.teacher_id)
      issues.push({ code: "teacher_busy", ...detail });
    if (paired?.group_id === assignment.group_id) issues.push({ code: "group_busy", ...detail });
    else if (context.membershipAvailable && paired) {
      const shared = sharedStudents(assignment.group_id, paired.group_id, context);
      if (shared.length) issues.push({ code: "students_overlap", count: shared.length, ...detail });
    }
    if (entry.room_id && other.room_id === entry.room_id)
      issues.push({ code: "room_busy", ...detail });
  }
  const room = context.rooms.find((row) => row.id === entry.room_id);
  if (room)
    issues.push(
      ...roomRequirements(
        room,
        assignment,
        context.membershipAvailable ? peakGroupSize(assignment.group_id, context) : null,
      ),
    );
  return issues;
}

export function placementAdvice(
  entry: Row,
  entries: Row[],
  assignments: Row[],
  context: PlanningContext,
  preferredTime: string,
) {
  const advice: ("morning" | "afternoon" | "same_subject")[] = [];
  const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
  const slot = context.slots.find((row) => row.id === entry.time_slot_id);
  if (preferredTime === "morning" && Number(slot?.position) > 3) advice.push("morning");
  if (preferredTime === "afternoon" && Number(slot?.position) <= 4) advice.push("afternoon");
  if (
    entries.some(
      (row) =>
        row.id !== entry.id &&
        row.cycle_week_id === entry.cycle_week_id &&
        row.day_of_week === entry.day_of_week &&
        assignments.find((item) => item.id === row.teaching_assignment_id)?.subject_id ===
          assignment?.subject_id &&
        assignments.find((item) => item.id === row.teaching_assignment_id)?.group_id ===
          assignment?.group_id,
    )
  )
    advice.push("same_subject");
  return advice;
}

export function placementBatch(
  rows: Row[],
  entries: Row[],
  assignments: Row[],
  context: PlanningContext,
) {
  const affected = new Set(rows.map((row) => row.id));
  const otherEntries = entries.filter((row) => !affected.has(row.id));
  const neighbors = (row: Row) => otherEntries.concat(rows.filter((other) => other.id !== row.id));
  const issues = rows.flatMap((row) => placementIssues(row, neighbors(row), assignments, context));
  return { otherEntries, neighbors, issues };
}
