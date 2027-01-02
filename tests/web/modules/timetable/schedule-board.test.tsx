import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { ScheduleBoard } from "@modules/timetable/schedule/components/ScheduleBoard";
import { useScheduleWorkspace } from "@modules/timetable/schedule/hooks/useScheduleWorkspace";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { extra, first, regular, second } from "./schedule-fixture";
import { draft } from "./version-fixture";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
});

function Board() {
  return <ScheduleBoard model={useScheduleWorkspace()} />;
}

function start(search: string) {
  history.replaceState(null, "", "/app/timetable?den=2026-10-23&" + search);
  useAuthStore.getState().setSessionUser({
    id: "t",
    active_role: "teacher",
    permissions: ["timetable.read", "profile.self.read"],
  } as User);
  const template = draft();
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    calls.push(url);
    const path = url.pathname;
    if (path.endsWith("/schedule")) return Response.json([regular]);
    if (path.endsWith("/schedule-bell-schedule"))
      return Response.json([{ timetable_version_id: "v", time_slots: [first, second] }]);
    if (path.endsWith("/extra-lessons"))
      return Response.json(
        ["t", "other"].map((teacher_id) => ({
          ...extra,
          teacher_id,
          id: teacher_id,
          subject_name: teacher_id === "t" ? "Dílna" : "Cizí výuka",
          starts_at: "2026-10-23T09:00:00+02:00",
          ends_at: "2026-10-23T09:45:00+02:00",
        })),
      );
    if (path.endsWith("/published-templates"))
      return Response.json([
        {
          ...template,
          version: { ...template.version, status: "published" },
          entries: template.entries.map((entry) => ({
            ...template.assignments[0],
            ...entry,
            subject_code: "MAT",
            subject_name: "Matematika",
          })),
        },
      ]);
    return Response.json([]);
  });
  mountWorkspace(<Board />);
  return calls;
}

it("shows only the teacher's own additional lesson alongside the changed room", async () => {
  const calls = start("scheduleView=day");
  await screen.findByText("Dílna");
  expect(screen.queryByText("Cizí výuka")).toBeNull();
  expect(screen.getAllByText(/Změna učebny/).length).toBeGreaterThan(0);
  const week = calls.find((url) => url.pathname.endsWith("/schedule"));
  expect(week?.searchParams.get("include_cancelled")).toBe("true");
  expect(week?.searchParams.get("date_from")).toBe("2026-10-19");
});

it("keeps dated changes and extra lessons out of the permanent timetable", async () => {
  const calls = start("scheduleVariant=regular");
  await screen.findByText("MAT");
  expect(screen.queryByText("ČJ")).toBeNull();
  expect(screen.queryByText(/Změna učebny/)).toBeNull();
  expect(calls.some((url) => url.pathname.endsWith("/extra-lessons"))).toBe(false);
});
