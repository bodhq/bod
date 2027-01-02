import type { User } from "@core/auth/api";

import { useAuthStore } from "@core/auth/store";
import { schoolQueries } from "@modules/school/families/queries";
import { useScheduleIntent } from "@modules/timetable/schedule/hooks/useScheduleIntent";
import { prepareWeek } from "@modules/timetable/schedule/queries";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@modules/timetable/schedule/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@modules/timetable/schedule/queries")>()),
  prepareWeek: vi.fn(),
}));
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function ScheduleLink() {
  useScheduleIntent();
  return (
    <a data-app-link href="/app/timetable">
      Rozvrh
    </a>
  );
}

function setup(role: string) {
  const client = new QueryClient();
  const prefetch = vi.spyOn(client, "prefetchQuery").mockResolvedValue(undefined);
  useAuthStore.setState({
    user: {
      id: "u",
      person_id: "person",
      active_role: role,
      permissions: ["timetable.read", "profile.self.read"],
    } as User,
  });
  render(
    <QueryClientProvider client={client}>
      <ScheduleLink />
    </QueryClientProvider>,
  );
  const visit = (query: string) => {
    const link = screen.getByRole("link");
    link.setAttribute("href", `/app/timetable?den=2026-09-10&${query}`);
    fireEvent.focusIn(link);
  };
  return { client, prefetch, visit };
}

it("prefetches only a child in a current successful parent roster", async () => {
  const { client, prefetch, visit } = setup("parent");
  const queryKey = schoolQueries.children().queryKey;
  visit("student=p");
  client.setQueryData(queryKey, [{ student_id: "p" }]);
  visit("student=unknown");
  expect(prefetch).not.toHaveBeenCalled();
  visit("student=p");
  expect(prepareWeek).toHaveBeenCalledWith(client, "2026-09-07", "p");
  expect(prefetch).toHaveBeenCalledWith(
    expect.objectContaining({
      queryKey: expect.arrayContaining(["schedule-lunch", "2026-09-07", "p"]),
    }),
  );
  await client.invalidateQueries({ queryKey });
  visit("student=p");
  expect(prefetch).toHaveBeenCalledTimes(1);
  expect(prepareWeek).toHaveBeenCalledTimes(1);
});
it("rejects foreign student ids and permanent weeks before loading lunch", () => {
  const { visit, prefetch } = setup("student");
  visit("student=other");
  visit("student=person&scheduleVariant=regular");
  expect(prepareWeek).not.toHaveBeenCalled();
  visit("student=person");
  expect(prefetch).toHaveBeenCalledOnce();
});
