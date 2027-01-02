import { moduleLink, pendingModulePath } from "@application/module-links";
import { notificationPresentation } from "@application/notification-presentation";
import { expect, it } from "vitest";

it("uses the registered route and preserves the module's own context", () => {
  expect(pendingModulePath("forms", "form=abc")).toBe("/app/forms?form=abc");
  const modules = [
    { id: "forms", navigation: { href: "/app/surveys?mode=all&form=previous#list" } },
  ];
  expect(moduleLink(modules, "forms", "form=abc")).toBe("/app/surveys?mode=all&form=abc#list");
  expect(notificationPresentation(modules).href("form_versions", "a/b&x")).toBe(
    "/app/surveys?mode=all&form=a%2Fb%26x#list",
  );
  expect(notificationPresentation([]).href("form_versions", "a")).toBeUndefined();
});

it("does not construct links to invalid destinations or dates", () => {
  for (const href of ["https://example.invalid/", "/app/../outside", "/login"]) {
    expect(moduleLink([{ id: "example", navigation: { href } }], "example")).toBeUndefined();
  }
  const notifications = notificationPresentation([
    { id: "timetable", navigation: { href: "/app/plan" } },
  ]);
  expect(
    notifications.href("lesson_occurrences", "id", { scheduled_date: "not-a-date" }),
  ).toBeUndefined();
  expect(notifications.href("lesson_occurrences", "id", { scheduled_date: "2026-03-16" })).toBe(
    "/app/plan?scheduleView=day&den=2026-03-16",
  );
});

const inbox = notificationPresentation(
  ["school", "classbook", "assignments", "communication", "timetable", "forms"].map((id) => ({
    id,
    navigation: { href: `/app/custom-${id}` },
  })),
);
it.each([
  [
    "timetable.lesson_changed",
    "lesson_occurrences",
    "lesson_occurrence_id",
    { scheduled_date: "2026-09-11" },
    "timetable?scheduleView=day&den=2026-09-11",
  ],
  [
    "timetable.lesson_changed",
    "timetable_extra_lessons",
    "extra_lesson_id",
    { scheduled_date: "2027-01-04" },
    "timetable?scheduleView=day&den=2027-01-04",
  ],
  [
    "classbook.excuse_submitted",
    "absence_excuse_requests",
    "request_id",
    {},
    "classbook?view=decide&request=key",
  ],
  [
    "classbook.excuse_decided",
    "absence_excuse_requests",
    "request_id",
    {},
    "classbook?view=excuses&request=key",
  ],
  [
    "classbook.absence_reminder",
    "attendance_records",
    "attendance_record_id",
    {},
    "classbook?view=attendance",
  ],
  ["forms.published", "form_versions", "version_id", {}, "forms?form=key"],
  [
    "communication.direct",
    "messages",
    "message_id",
    { conversation_id: "a/b" },
    "communication?conversation=a%2Fb&message=key",
  ],
  [
    "communication.team_invited",
    "communication_teams",
    "team_id",
    {},
    "communication?pane=teams&team=key",
  ],
  [
    "assignments.feedback",
    "assignment_submissions",
    "submission_id",
    { assignment_id: "x & y" },
    "assignments?assignment=x%20%26%20y",
  ],
  [
    "assignments.returned",
    "assignment_submissions",
    "submission_id",
    { assignment_id: "x" },
    "assignments?assignment=x",
  ],
  ["assignments.updated", "school_assignments", "assignment_id", {}, "assignments?assignment=key"],
  [
    "activities.published",
    "activity_versions",
    "version_id",
    {},
    "assignments?assignmentArea=quizzes&activity=key",
  ],
] as const)("links %s only to the matching module and source", (event, source, identity, extra, destination) => {
  const parameters = { ...extra, [identity]: "key" };
  expect(inbox.href(source, "key", parameters, event)).toBe(`/app/custom-${destination}`);
  expect(inbox.href(source, "wrong", parameters, event)).toBeUndefined();
  expect(inbox.href("school_identity_requests", "key", parameters, event)).toBeUndefined();
  expect(notificationPresentation([]).href(source, "key", parameters, event)).toBeUndefined();
});
it("does not turn a malformed notification into an unrelated task or message", () => {
  for (const parameters of [
    { lesson_occurrence_id: "id", scheduled_date: "2027-01-04" },
    { extra_lesson_id: "id", scheduled_date: "2027-02-29" },
    { extra_lesson_id: "id" },
  ]) {
    expect(
      inbox.href("timetable_extra_lessons", "id", parameters, "timetable.lesson_changed"),
    ).toBeUndefined();
  }
  expect(inbox.href("form_versions", "id", {}, "unknown.event")).toBeUndefined();
  expect(inbox.href("school_identity_requests", "id", {}, "school.correction_updated")).toBe(
    "/app/custom-school",
  );
  expect(
    inbox.href(
      "messages",
      "id",
      { message_id: "id", conversation_id: " " },
      "communication.mentioned",
    ),
  ).toBeUndefined();
  expect(
    inbox.href(
      "assignment_submissions",
      "id",
      { submission_id: "id", assignment_id: "" },
      "assignments.feedback",
    ),
  ).toBeUndefined();
  expect(inbox.href("assignment", "id")).toBe("/app/custom-assignments?assignment=id");
  expect(inbox.href("form_version", "id")).toBe("/app/custom-forms?form=id");
});
