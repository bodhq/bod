import type { EntryOverview, VersionOverview } from "@bod/api-client/types.gen";

import { common, first, regular, second } from "./schedule-fixture";

const created = { created_by: "scheduler", created_at: "2026-08-20T08:00:00Z" };

export function placement(id: string, changes: Partial<EntryOverview> = {}): EntryOverview {
  return {
    id,
    timetable_version_id: regular.timetable_version_id,
    teaching_assignment_id: "czech",
    cycle_week_id: "week-a",
    day_of_week: 5,
    time_slot_id: first.id,
    room_id: common.room_id,
    room_name: common.room_name,
    room_code: "101",
    is_locked: false,
    ...changes,
  };
}

export function draft(entries = [placement(regular.timetable_entry_id)]): VersionOverview {
  return {
    revision: "reviewed-revision",
    editable: true,
    plan_editable: true,
    plan: {
      ...created,
      id: "plan",
      school_year_id: "year",
      name: "Plán výuky",
      timezone: "Europe/Prague",
      cycle_anchor_monday: "2026-08-31",
      frozen_at: null,
    },
    version: {
      ...created,
      id: regular.timetable_version_id,
      name: "Podzimní varianta",
      status: "draft",
      based_on_version_id: null,
      distance_model_id: null,
      teaching_plan_id: "plan",
      time_grid_id: first.time_grid_id,
      valid_from: "2026-09-01",
      valid_to: "2027-02-01",
      published_at: null,
    },
    assignments: [
      {
        teaching_assignment_id: "czech",
        group_id: common.group_id,
        group_name: common.group_name,
        subject_id: common.subject_id,
        subject_name: common.subject_name,
        subject_code: regular.subject_code,
        teacher_id: common.teacher_id,
        teacher_name: common.teacher_name,
        required_room_type_code: null,
      },
    ],
    entries,
    cycle_weeks: ["A", "B"].map((code, index) => ({
      code,
      id: `week-${code.toLowerCase()}`,
      name: code,
      teaching_plan_id: "plan",
      position: index + 1,
    })),
    time_slots: [first, second],
    workloads: [],
  };
}
