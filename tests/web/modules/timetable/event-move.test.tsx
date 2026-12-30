import "@modules/timetable/i18n";
import { EventMovePreview } from "@modules/timetable/substitution/calendar/components/EventMovePreview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const request = vi.hoisted(() => vi.fn());
vi.mock("@core/records/api", async (original) => ({
  ...(await original<typeof import("@core/records/api")>()),
  request,
}));
afterEach(() => {
  cleanup();
  request.mockReset();
});
it("previews only the final occurrence interval and reports conflicting reservations", async () => {
  request.mockResolvedValue({
    teaching: { total: 3, timetable_coverage: "complete" },
    reservation_moves: [{ can_move: false }],
    reservation_decision: "conflict",
  });
  const client = new QueryClient();
  const preview = (start: string) => (
    <QueryClientProvider client={client}>
      <EventMovePreview
        eventId="event"
        occurrenceId="date"
        starts_at={start}
        ends_at="2027-01-07T12:00:00Z"
      />
    </QueryClientProvider>
  );
  const { rerender } = render(preview("2027-01-07T08:00:00Z"));
  rerender(preview("2027-01-07T09:00:00Z"));
  expect(await screen.findByText("Dotčené hodiny výuky: 3")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Některé rezervace nelze přesunout");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "POST",
    "/api/v1/timetable/calendar-events/event/move-preview",
    expect.objectContaining({
      body: {
        occurrence_id: "date",
        starts_at: "2027-01-07T09:00:00Z",
        ends_at: "2027-01-07T12:00:00Z",
      },
    }),
  );
});
