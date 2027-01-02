import { StudyTransfer } from "@modules/school/administration/history/components/StudyTransfer";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { preview, save } = vi.hoisted(() => ({ preview: vi.fn(), save: vi.fn() }));
vi.mock("@modules/school/administration/api", () => ({
  previewStudyTransfer: preview,
  useSchoolAdministrationActions: () => ({ importStudyEvents: save }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const events = [
  { event_type: "started" as const, source_reference: "test", effective_on: "2026-09-01" },
];

function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyTransfer
        student="student"
        institution="school"
        open
        ready={false}
        rows={[]}
        events={events}
        replace={vi.fn()}
        prepare={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(preview).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Ověřit na serveru školy"));
}

it("sends only the confirmed preview revision and requires another check after rejection", async () => {
  preview.mockResolvedValue({
    confirmation_available: true,
    revision: "checked",
    rows: [{ status: "new" }],
  });
  save.mockRejectedValue(new Error("stale"));
  mount();
  const button = await screen.findByText(/Importovat nové/);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0]?.[0]).toEqual({
    version: 1,
    events,
    student_id: "student",
    institution_id: "school",
    expected_revision: "checked",
  });
  await waitFor(() => expect(screen.queryByText(/Importovat nové/)).toBeNull());
});
it("blocks the whole batch when the server flags a conflict", async () => {
  preview.mockResolvedValue({ confirmation_available: false, rows: [{ status: "conflict" }] });
  mount();
  await screen.findByText(/Rozpor s historií/);
  expect(screen.queryByText(/Importovat nové/)).toBeNull();
  expect(save).not.toHaveBeenCalled();
});
