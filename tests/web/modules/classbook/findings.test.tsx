import type { CompletenessIssue } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ClassFindings } from "@modules/classbook/completeness/views/ClassFindings";
import "@modules/classbook/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

const planned: CompletenessIssue = {
  code: "unlinked_lesson",
  starts_at: "2026-10-12T08:00:00+02:00",
  scheduled_date: "2026-10-12",
  timetable_entry_id: "recurring",
  lesson_occurrence_id: "october",
};
const written: CompletenessIssue = {
  ...planned,
  code: "missing_attendance",
  classbook_entry_id: "written",
};

function findings(issues: CompletenessIssue[], schedule: boolean) {
  const calls: URL[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "staff", permissions: schedule ? ["timetable.read"] : [] } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    calls.push(url);
    if (url.pathname.endsWith("/completeness"))
      return Response.json({
        checked_scheduled_lessons: 2,
        checked_extra_lessons: 1,
        checked_entries: 1,
        checked_participants: 3,
        total_issues: issues.length,
        issues,
      });
    if (url.pathname.endsWith("/timetable/schedule"))
      return Response.json([
        {
          ...planned,
          subject_name: "Hudební výchova",
          teacher_name: "Jana Nová",
          group_name: "1.A",
        },
        { ...planned, scheduled_date: "2026-10-19", subject_name: "Jiná hodina" },
      ]);
    return Response.json([]);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ClassFindings classId="class-a" period={{ from: "2026-10-01", to: "2026-10-31" }} />
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  return { calls, client };
}

it.each([
  true,
  false,
])("preserves journal links and gates schedule lookups by permission %s", async (schedule) => {
  const { calls, client } = findings(
    [planned, ...["one", "two"].map((student_id) => ({ ...written, student_id }))],
    schedule,
  );
  await screen.findByText("Počet žáků: 2");
  await waitFor(() => expect(client.isFetching()).toBe(0));
  const link = (name: string) =>
    new URL(screen.getByRole<HTMLAnchorElement>("link", { name }).href);
  expect(link("Otevřít zápis").searchParams.get("hodina")).toBe("written");
  expect(calls.some((url) => url.pathname.endsWith("/timetable/schedule"))).toBe(schedule);
  if (schedule) {
    expect(screen.getAllByText("Hudební výchova")).toHaveLength(2);
    expect(screen.queryByText("Jiná hodina")).toBeNull();
    expect(Object.fromEntries(link("Otevřít hodinu").searchParams)).toMatchObject({
      view: "lessons",
      journalScope: "school",
      den: "2026-10-12",
      hodina: "recurring:2026-10-12",
    });
  } else expect(screen.queryByRole("link", { name: "Otevřít hodinu" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Bez zápisu" }));
  expect(screen.queryByRole("link", { name: "Otevřít zápis" })).toBeNull();
});

it("checks the last day inclusively and avoids loading schedules for an empty report", async () => {
  const { calls } = findings([], true);
  await screen.findByText("Ve zvoleném rozsahu nejsou nálezy");
  const url = mustExist(calls.find((item) => item.pathname.endsWith("/completeness")));
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    class_id: "class-a",
    date_from: "2026-10-01",
    date_to: "2026-11-01",
  });
  expect(calls.some((item) => item.pathname.endsWith("/timetable/schedule"))).toBe(false);
});
