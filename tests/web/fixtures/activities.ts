import type {
  ActivityCatalogItem,
  AssignmentProgress,
  AssignmentRead,
  LiveContextRead,
  LiveProgress,
  LiveProjection,
  TeacherActivityRead,
} from "@bod/api-client";

const created = "2026-10-12T08:00:00Z";
const shared = {
  created_by: "viewer",
  created_at: created,
  revision: "r1",
  published_at: created,
  status: "published",
  group_id: "g",
  group_name: "2.A",
  subject_id: "s",
  subject_name: "Čeština",
  due_at: "2030-10-20T12:00:00Z",
} as const;
const quiz = {
  ...shared,
  id: "quiz",
  activity_id: "grammar",
  title: "Vyjmenovaná slova",
  number: 1,
  archived_at: null,
  channel_id: null,
  lesson_occurrence_id: null,
  school_year_id: "year",
  kind: "quiz",
  delivery_mode: "self",
  capabilities: {
    can_archive: true,
    can_create_revision: true,
    can_create_live_session: false,
    can_edit: false,
    can_publish: false,
  },
} satisfies ActivityCatalogItem;
const session = {
  id: "round",
  title: "Slovní druhy",
  version_id: "live",
  status: "revealed",
  created_at: created,
  channel_id: null,
  lesson_occurrence_id: null,
} satisfies LiveContextRead;
const counts = {
  participant_count: 2,
  response_count: 1,
  question_index: 0,
  question_closes_at: null,
};
const question = { id: "q", prompt: "Které slovo je sloveso?", options: ["číst", "kniha"] };

const records: Record<string, unknown> = {
  assignments: [
    {
      ...shared,
      id: "task",
      title: "Čtenářský deník",
      instructions: "Popište hlavní postavu.",
      updated_at: created,
      allow_late: true,
      allow_resubmission: true,
      current_version_number: 1,
    } satisfies AssignmentRead,
  ],
  "assignments/task/lesson-link": {
    id: "lesson",
    lesson_occurrence_id: "occurrence",
    assignment_id: "task",
    assignment_revision: shared.revision,
    created_at: created,
    created_by: "viewer",
    timetable_installed: true,
  },
  "assignments/task/channel-link": null,
  "assignments/task/progress": {
    assignment_id: "task",
    expected_count: 1,
    matched_count: 1,
    submitted_count: 0,
    limit: 20,
    offset: 0,
    students: [
      {
        student_id: "p",
        student_name: "Eva Malá",
        state: "missing",
        next_action: "await_submission",
        assignment_version_number: null,
        attempt: null,
        can_give_feedback: false,
        can_return: false,
        late: null,
        revision: null,
        submission_id: null,
        submitted_at: null,
      },
    ],
  } satisfies AssignmentProgress,
  "activities/catalog": {
    items: [
      quiz,
      {
        ...quiz,
        id: "live",
        activity_id: "words",
        title: session.title,
        delivery_mode: "live",
        capabilities: { ...quiz.capabilities, can_create_live_session: true },
      } satisfies ActivityCatalogItem,
    ],
    has_more: false,
    next_cursor: null,
  },
  "activities/versions/quiz": {
    ...quiz,
    context: quiz,
    max_attempts: 2,
    questions: [
      {
        id: "q1",
        prompt: "Vyberte správný tvar.",
        options: ["být", "bít"],
        correct_option: "být",
      },
    ],
  } satisfies TeacherActivityRead,
  "activities/versions/quiz/results": [],
  "activities/live/catalog": { items: [session], has_more: false, next_cursor: null },
  "activities/live/round/host": {
    ...counts,
    title: session.title,
    question_count: 1,
    can_open_next: false,
    allowed_actions: ["finish"],
    session: { ...session, ...counts, updated_at: created, created_by: "viewer", revision: "r2" },
  } satisfies LiveProgress,
  "activities/live/round/projection": {
    ...counts,
    id: session.id,
    status: session.status,
    leaderboard: null,
    question,
    response_distribution: { číst: 1, kniha: 0 },
    revealed_correct_option: "číst",
  } satisfies LiveProjection,
  "activities/live/round/participants": [{ student_id: "p", name: "Eva Malá", joined_at: created }],
};

export function activityResult(url: URL) {
  return records[url.pathname.replace(/^\/api\/v1\//, "")];
}
