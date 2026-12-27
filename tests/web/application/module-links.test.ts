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
