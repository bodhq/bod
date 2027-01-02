import { File } from "node:buffer";

import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { StudyHistory } from "@modules/school/administration/history/views/StudyHistory";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { load, save } = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("@modules/school/administration/api", () => ({
  previewStudyTransfer: vi.fn(),
  administrationQueries: {
    studyEvents: (student: string, institution: string, all: boolean, offset: number) => ({
      queryKey: ["history", student, institution, all, offset],
      queryFn: load,
    }),
  },
  useSchoolAdministrationActions: () => ({ createStudyEvent: save, importStudyEvents: vi.fn() }),
}));
vi.mock("@core/records/components/RecordPicker", () => ({ RecordPicker: () => null }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/");
});
const student = "aef6b2eb-07c4-48ef-89c5-135636fea106";
const institution = "40d76abe-96aa-4ca0-bbb8-3d4bdfaaed17";
const item = {
  event_type: "field_changed",
  field_code: "A",
  source_reference: "fictional",
  effective_on: "2026-03-01",
};
it.each([
  true,
  false,
])("reviews one event with no automatic write (concurrent change: %s)", async (changed) => {
  const client = new QueryClient();
  load.mockResolvedValue([]);
  window.history.replaceState(null, "", `/?registryStudent=${student}`);
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <StudyHistory institution={institution} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText("Porovnat historii před přenosem"));
  const file = new File(
    [
      JSON.stringify({
        version: 1,
        student_id: student,
        institution_id: institution,
        events: [item],
      }),
    ],
    "test.json",
  );
  fireEvent.change(screen.getByLabelText(/Historie ve formátu JSON/), {
    target: { files: [file] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Připravit událost" }));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("fictional")).toBeVisible();
  const submit = screen.getByRole("button", { name: "Uložit" });
  if (changed) {
    client.setQueryData(
      ["history", student, institution, true, 0],
      [{ ...item, id: "new", student_id: student, institution_id: institution }],
    );
    await waitFor(() => expect(submit).toBeDisabled());
    expect(save).not.toHaveBeenCalled();
  } else {
    fireEvent.click(submit);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          ...item,
          student_id: student,
          institution_id: institution,
          corrects_event_id: null,
        }),
      ),
    );
  }
});
