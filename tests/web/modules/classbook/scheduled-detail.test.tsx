import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/classbook/i18n";
import { ScheduledLessonDetail } from "@modules/classbook/journal/components/ScheduledLessonDetail";
import "@modules/timetable/i18n";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { regular } from "../timetable/schedule-fixture";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

const entry = {
  ...regular,
  id: "signed",
  actual_teacher_id: "t",
  actual_room_id: "other",
  topic: "Shoda přísudku",
  status: "signed",
  signed_at: regular.ends_at,
};
const schedule = [regular, { ...regular, room_id: "other", room_code: "D302" }];
const participants = ["late", "absent", "present", "released_early", null].map((status, index) => ({
  student_id: String(index),
  name: "Žák " + index,
  attendance: status && {
    id: "attendance-" + index,
    recorded_at: regular.ends_at,
    status,
    note: "Docházka " + index,
    late_minutes: status === "late" ? 7 : null,
    missed_minutes: 7,
    is_excused: index === 1,
    excuse_reason: index === 1 ? "Lékař" : null,
    excused_at: index === 1 ? regular.ends_at : null,
  },
}));

function login(
  role: string,
  permissions = ["classbook.read", "classbook.write", "attendance.request"],
) {
  useAuthStore.getState().setUser({
    id: "account",
    person_id: role === "student" ? "0" : "t",
    active_role: role,
    permissions,
  } as User);
}

function show(role: string, entries: object[] = [entry], student = "1") {
  login(role);
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    paths.push(path);
    if (path.endsWith("/my-lessons")) return Response.json(entries);
    if (path.endsWith("/my-excuse-requests")) return Response.json([]);
    const lesson = entries.find((item) => path.endsWith("/" + (item as typeof entry).id));
    return Response.json({ lesson, participants });
  });
  const view = mountWorkspace(
    <ScheduledLessonDetail lesson={regular} schedule={schedule} student={student} />,
  );
  return { paths, view };
}

it.each([
  "other-id",
  null,
])("prefers the exact occurrence over an earlier same-slot record (%s)", async (id) => {
  const { paths } = show("teacher", [
    { ...entry, id: "wrong", topic: "Jiná hodina", lesson_occurrence_id: id },
    entry,
  ]);
  await screen.findByText(entry.topic);
  expect(paths.some((path) => path.endsWith("/wrong"))).toBe(false);
  expect(screen.getByText(/D302/)).toBeVisible();
  expect(screen.getByText("Žák 0")).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { expanded: false }));
  expect(screen.getByText("Žák 0")).toBeVisible();
  expect(screen.getByText("Lékař")).toBeVisible();
  expect(screen.getByText("Žák 4")).toBeVisible();
});

it.each(["parent", "student"])("limits %s attendance to the appropriate pupil", async (role) => {
  const { paths } = show(role);
  const own = role === "parent" ? 1 : 0;
  await screen.findByText("Docházka " + own);
  expect(screen.queryByText("Docházka " + (1 - own))).toBeNull();
  expect(paths.some((path) => path.endsWith("/my-excuse-requests"))).toBe(true);
});

it("clears room and journal data immediately when read permission is lost", async () => {
  show("teacher");
  await screen.findByText(entry.topic);
  act(() => login("teacher", []));
  expect(screen.queryByText(entry.topic)).toBeNull();
  expect(screen.queryByText(/D302/)).toBeNull();
});

it("blocks the editor for ambiguous records and recovers after a refresh", async () => {
  const entries = [entry, { ...entry, id: "duplicate" }];
  const { paths } = show("teacher", entries);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/více zápisů/);
  expect(paths.some((path) => path.includes("/lessons/"))).toBe(false);
  expect(screen.queryByRole("link", { name: /zápis|Zapsat/ })).toBeNull();
  entries.pop();
  fireEvent.click(screen.getByRole("button", { name: /Zkusit znovu/ }));
  await screen.findByText(entry.topic);
});
