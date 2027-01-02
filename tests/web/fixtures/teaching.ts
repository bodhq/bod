import type {
  AssessmentRead,
  AttendanceReviewRead,
  ClassbookEntriesRead,
  EventRead,
  GradebookRead,
  GradeRead,
  ReservationRead,
  ReservationSeriesRead,
  ResourceRead,
} from "@bod/api-client/types.gen";

import { record } from "../modules/classbook/attendance-fixture";

const created_at = "2026-10-12T08:00:00Z";
const lesson = {
  starts_at: "2026-10-12T07:00:00Z",
  ends_at: "2026-10-12T07:45:00Z",
  timezone: "Europe/Prague",
  created_at,
  updated_at: created_at,
};
const entry = {
  ...lesson,
  id: "entry",
  actual_room_id: "r",
  actual_teacher_id: "viewer",
  created_by: "viewer",
  updated_by: "viewer",
  group_id: "g",
  subject_id: "s",
  lesson_occurrence_id: null,
  status: "draft",
  topic: "Slovní druhy",
  note: null,
  signed_at: null,
  signed_by: null,
} satisfies ClassbookEntriesRead;
export const absence = {
  ...record("missing"),
  ...lesson,
  student_id: "p",
  student_name: "Jan Malý",
  group_id: "g",
  group_name: "2.A",
  subject_name: "Čeština",
  classbook_entry_id: entry.id,
  excuse_state: "unresolved",
  request_id: null,
  unexcused_at: null,
  unexcused_by: null,
  can_decide: true,
} satisfies AttendanceReviewRead;
const period = {
  group_id: "g",
  subject_id: "s",
  period_from: "2026-09-01",
  period_to: "2027-08-31",
};
const assessment = {
  ...period,
  id: "dictation",
  title: "Diktát",
  created_at,
  created_by: "viewer",
  graded_on: "2026-10-12",
  kind: "test",
  weight: "1",
  status: "draft",
  published_at: null,
  revision: "a1",
  scale: ["1", "2", "3", "4", "5"],
  scale_values: { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 },
} satisfies AssessmentRead;
export const grade = {
  ...assessment,
  id: "mark",
  assessment_id: assessment.id,
  assessment_title: assessment.title,
  comment: "Pozor na čárky",
  student_name: "Jan Malý",
  student_id: "p",
  subject_name: "Čeština",
  group_name: "2.A",
  teacher_name: "Jana Nová",
  updated_at: created_at,
  value: "2",
} satisfies GradeRead;
const book = {
  ...period,
  group_name: "2.A",
  subject_name: "Čeština",
  school_year_id: "year",
  roster_on: assessment.graded_on,
  roster_scope: "on_date",
  grade_scope: "all",
  assessment_limit: 50,
  assessment_offset: 0,
  assessment_scope: "all",
  assessments: [assessment],
  assessments_have_more: false,
  grade_limit: 100,
  grade_offset: 0,
  grades_truncated: false,
  student_limit: 50,
  student_offset: 0,
  student_total: 1,
  students: [
    { student_id: "p", grades: [grade], name: "Jan Malý", name_source: "account", outcomes: [] },
  ],
} satisfies GradebookRead;

const resource = {
  id: "kit",
  name: "Mikroskop",
  kind: "equipment",
  capacity: 4,
  room_id: null,
  is_active: true,
} satisfies ResourceRead;
const slot = {
  resource_id: resource.id,
  purpose: "Pokusy",
  quantity: 2,
  starts_at: "2099-05-04T08:00:00Z",
  ends_at: "2099-05-04T09:00:00Z",
};
export const booking = {
  ...slot,
  resource_name: resource.name,
  availability_verified: true,
  id: "slot",
  cancelled_at: null,
  created_at,
  reserved_by: "viewer",
  revision: "r1",
  series_id: "group",
  series_position: 1,
  status: "active",
} satisfies ReservationRead;
export const series = {
  id: "group",
  can_manage: true,
  created_at,
  reserved_by: "viewer",
  status: "active",
  revision: "s1",
  resource_id: resource.id,
  resource_name: resource.name,
  definition: { ...slot, repeat_count: 2, timezone: lesson.timezone },
  reservations: [
    booking,
    {
      ...booking,
      id: "next",
      series_position: 2,
      starts_at: "2099-05-11T08:00:00Z",
      ends_at: "2099-05-11T09:00:00Z",
    },
  ],
} satisfies ReservationSeriesRead;
const event = {
  ...lesson,
  starts_at: slot.starts_at,
  ends_at: slot.ends_at,
  title: "Den vědy",
  id: "science",
  location: "Laboratoř",
  organizer_id: "viewer",
  revision: "e1",
  target_group_ids: [],
  description: "Pozorování buněk",
  all_day: false,
  status: "active",
} satisfies EventRead;

const summary = { ...entry, group_name: "2.A", subject_name: "Čeština", subject_code: "ČJ" };
const records: Record<string, unknown> = {
  "classbook/my-lessons": [summary],
  "classbook/lessons/entry": {
    lesson: summary,
    participants: [{ student_id: "p", name: "Jan Malý", attendance: absence }],
  },
  "grading/grades/average": {
    ...period,
    average: null,
    student_id: "p",
    contributions: [],
    included_grade_ids: [],
    scope: "authorized_teaching",
  },
  "classbook/classbook-entries": [entry],
  "classbook/attendance-review": [absence],
  "grading/gradebook": book,
  "grading/assessments": [assessment],
  "grading/assessments/dictation": assessment,
  "grading/grades": [grade],
  "grading/grades/mark": grade,
  "grading/grades/mark/history": [],
  "reservations/resources": [resource],
  reservations: series.reservations,
  "reservations/series": [series],
  "reservations/series/group": series,
  "school-calendar/events": [event],
  "school-calendar/events/science/occurrences": [
    { ...event, event_id: event.id, id: "visit", status: "scheduled", created_by: "viewer" },
  ],
};

export function teachingResult(url: URL) {
  return records[url.pathname.replace(/^\/api\/v1\//, "")];
}
