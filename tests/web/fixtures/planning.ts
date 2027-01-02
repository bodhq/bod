import { common, first, regular, second } from "../modules/timetable/schedule-fixture";
import { draft } from "../modules/timetable/version-fixture";

const overview = draft();
const year = { id: "year", name: "2026/2027", starts_on: "2026-09-01", ends_on: "2027-09-01" };
const interval = { valid_from: year.starts_on, valid_to: year.ends_on };
const group = {
  id: "g",
  name: "2.A",
  school_year_id: year.id,
  class_id: "a",
  kind: "class",
  ...interval,
};
const subject = { id: "s", name: common.subject_name, code: "ČJ", is_active: true };
const teacher = {
  id: "t",
  username: "jana",
  first_name: "Jana",
  last_name: "Nová",
  display_name: common.teacher_name,
  is_teacher: true,
  is_active: true,
};
const rooms = ["r", "old"].map((id, i) => ({
  id,
  code: String(101 + i),
  name: i ? "Studovna" : common.room_name,
  is_active: true,
  room_type_code: "standard",
  building_id: "b",
  floor_id: "floor",
  capacity: 30,
  x: 50 + 200 * i,
  y: 50,
  width: 150,
  height: 100,
}));
const types = [{ id: "standard", name: "Kmenová", code: "standard", is_active: true }];
const assignment = {
  id: "czech",
  teaching_plan_id: "plan",
  group_id: "g",
  subject_id: "s",
  teacher_id: "t",
  consecutive_periods: 1,
  weekly_periods: 2,
  required_room_type_code: null,
  ...interval,
};
const workloads = overview.cycle_weeks.map((week, i) => ({
  teaching_assignment_id: assignment.id,
  cycle_week_id: week.id,
  required_periods: 2,
  scheduled_periods: 1 - i,
  remaining_periods: 1 + i,
}));
const created_at = "2026-09-01T10:00:00Z";
const student = {
  id: "student",
  person_id: "p",
  first_name: "Jan",
  last_name: "Malý",
  record_code: "S001",
  created_at,
  created_by: "viewer",
  account_status: "active",
  account_id: "p",
  revision: "1",
};
const people = [
  { ...teacher, person_id: "t", account_id: "t", record_code: "T001", school_roles: ["teacher"] },
  { ...student, registry_student_id: student.id, school_roles: ["student"] },
].map((row) => ({
  ...row,
  account_status: "active",
  revision: "1",
  is_active: true,
}));
const records: Record<string, unknown> = {
  "school/unassigned-students": [{ id: "free", name: "Eva Bílá", record_code: "S002" }],
  "registry/reconciliation/students/student/memberships": {
    registry_student_id: student.id,
    linked_user_id: "p",
    revision: "1",
    class_enrollments: [
      {
        id: "enrollment",
        person_id: "p",
        account_id: "p",
        school_year_id: year.id,
        target_id: "a",
        target_name: "2.A",
        ...interval,
      },
    ],
    explicit_group_memberships: [],
    derived_class_memberships: [],
  },
  "registry/students": [student],
  "registry/students/student": student,
  "school/classes/a/context": {
    class_id: "a",
    class_name: "2.A",
    school_year_id: year.id,
    class_teacher_id: "t",
    registry_link_accessible: true,
    total_students: 1,
    limit: 50,
    offset: 0,
    students: [
      {
        id: "p",
        name: "Jan Malý",
        enrollment_id: "enrollment",
        ...interval,
        groups: [group],
        authorized_contacts: [],
        name_source: "registry",
        registry_student_id: student.id,
      },
    ],
  },
  "admin/users": [
    teacher,
    {
      id: "p",
      username: "student",
      first_name: "Jan",
      last_name: "Malý",
      is_student: true,
      is_active: true,
    },
  ],
  "school/school-years": [year],
  "school/classes": [
    { id: "a", school_year_id: year.id, name: "2.A", grade_level: 2, class_teacher_id: "t" },
  ],
  "school/subjects": [subject],
  "school/teaching-groups": [group],
  "school/teaching-group-memberships": [
    { id: "membership", group_id: "g", student_id: "p", ...interval },
  ],
  "school/class-enrollments": [{ id: "enrollment", class_id: "a", student_id: "p", ...interval }],
  rooms,
  "rooms/buildings": [{ id: "b", code: "B", name: "Budova", is_active: true }],
  "rooms/building-floors": [{ id: "floor", building_id: "b", name: "Přízemí", position: 0 }],
  "rooms/buildings/b/layout": {
    id: "b",
    name: "Budova",
    code: "B",
    address: null,
    floors: [
      { id: "floor", building_id: "b", name: "Přízemí", number: 0, width: 800, height: 600, rooms },
    ],
  },
  "rooms/room-types": types,
  "rooms/room-distance-models": [{ id: "model", name: "Přesuny", is_active: true }],
  "rooms/room-connections": [
    { id: "route", from_room_id: "r", to_room_id: "old", minutes: 5, distance_model_id: "model" },
  ],
  "timetable/planning-school-years": [year],
  "timetable/planning-resources": {
    school_year: year,
    groups: [group],
    teachers: [teacher],
    subjects: [subject],
    rooms,
    room_types: types,
  },
  "timetable/teaching-plans": [overview.plan],
  "timetable/teaching-plans/plan/cycle": {
    teaching_plan_id: "plan",
    revision: overview.revision,
    cycle_anchor_monday: overview.plan.cycle_anchor_monday,
    weeks: overview.cycle_weeks,
    steps: overview.cycle_weeks.map((week) => ({
      id: "step-" + week.id,
      teaching_plan_id: "plan",
      cycle_week_id: week.id,
      duration_weeks: 1,
      position: week.position,
    })),
    calendar: [
      {
        cycle_week_id: "week-a",
        teaching_plan_id: "plan",
        week_starts_on: "2026-10-19",
        is_override: false,
      },
    ],
  },
  "timetable/preference-defaults": {
    rules: [
      {
        code: "minimize_gaps",
        enforcement: "preference",
        weight: 5,
        parameters: {},
        requires_target: false,
      },
    ],
  },
  "timetable/timetable-versions/v/diagnostics": {
    timetable_version_id: "v",
    revision: overview.revision,
    soft_penalty: 0,
    issues: [],
    publication: { can_publish: true, issues: [] },
  },
  "timetable/timetable-versions/v/planning-priorities": [],
  "timetable/timetable-versions/v/operations": [],
  "timetable/timetable-versions/v/generation-runs": [],
  "timetable/timetable-versions/v/snapshots": [],
  "timetable/generation-capabilities": {
    modes: ["fill", "improve", "full"],
    max_time_limit_seconds: 300,
    max_selected_assignments: 50,
    max_cycle_weeks: 4,
    max_node_limit: 100000,
    default_time_limit_seconds: 60,
  },
  "timetable/timetable-versions/v/readiness": {
    revision: overview.revision,
    timetable_version_id: "v",
    status_counts: {},
    findings: [],
    limit: 50,
    offset: 0,
    blocking_count: 0,
    incomplete_count: 0,
    total: 0,
    total_findings: 0,
  },
  "timetable/timetable-versions/v/analysis": {
    revision: overview.revision,
    timetable_version_id: "v",
    scope: { rules: [], unsupported_rules: [] },
    complete: true,
    data_gaps: [],
    soft_penalty: 0,
    issues: [],
    total_issues: 0,
    metrics: [{ code: "actual_lessons", unit: "periods", status: "verified", value: 1 }],
    total_metrics: 1,
    offset: 0,
    limit: 50,
  },
  "timetable/teaching-assignments": [assignment],
  "timetable/teaching-cycle-weeks": overview.cycle_weeks,
  "timetable/teaching-assignment-weeks": workloads.map((row, i) => ({
    ...row,
    id: "load" + i,
    periods: 2,
  })),
  "timetable/time-grids": [{ id: "grid", name: "Hlavní zvonění", school_year_id: year.id }],
  "timetable/time-slots": [first, second],
  "timetable/timetable-versions": [
    overview.version,
    { ...overview.version, id: "copy", name: "Záloha" },
  ],
  "timetable/timetable-entries": overview.entries,
  "timetable/timetable-versions/v/overview": { ...overview, workloads },
  "timetable/timetable-versions/copy/overview": {
    ...overview,
    version: { ...overview.version, id: "copy", name: "Záloha" },
    entries: [],
  },
  "timetable/schedule": [regular],
};

for (const person of people) {
  const id = person.person_id;
  records["admin/users/" + id] = {
    ...person,
    id,
    username: id === "t" ? "jana" : "student",
    roles: person.school_roles,
  };
  records["people/" + id] = {
    ...person,
    id,
    created_at,
    updated_at: created_at,
    redirected_to_id: null,
  };
  records["school/people/" + id + "/context"] = {
    ...person,
    classes: [],
    family: [],
    delegable_role_codes: person.school_roles,
  };
  records["school/people/" + id + "/roles"] = { roles: person.school_roles, revision: "1" };
}

export function planningResult(url: URL) {
  if (url.pathname === "/api/v1/school/people") {
    if (Number(url.searchParams.get("offset")) > 0) return [];
    const role = url.searchParams.get("school_role");
    return people.filter((person) => !role || person.school_roles.includes(role));
  }
  return records[url.pathname.replace(/^\/api\/v1\//, "")];
}
