import type { LessonChangesCreate, SubstitutionPreview } from "@bod/api-client/types.gen";

import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { substitutionApi } from "@modules/timetable/substitution/api";
import { SubstitutionReview } from "@modules/timetable/substitution/views/SubstitutionReview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { lesson } from "../../../../modules/timetable/web/tests/lesson";
import { resources, workflows } from "../../fixtures/catalog";
import { render } from "../../render";

vi.mock("@modules/timetable/workspace/hooks/usePlanningData", () => ({
  usePlanningData: () => ({ rows: () => [] }),
}));
vi.mock("@modules/timetable/substitution/api", () => ({
  substitutionApi: { previewSubstitution: vi.fn(), applySubstitution: vi.fn() },
  lessonChangeLimit: 100,
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const changes: LessonChangesCreate[] = [
  { lesson_occurrence_id: "lesson", change_type: "cancelled", room_changed: false },
];
function review(overrides: Partial<SubstitutionPreview> = {}) {
  vi.mocked(substitutionApi.previewSubstitution).mockResolvedValue({
    revision: "review-1",
    expires_at: new Date(Date.now() + 900000).toISOString(),
    can_apply: true,
    before: [{ ...lesson }],
    after: [{ ...lesson, change_type: "cancelled" }],
    issues: [],
    affected_teacher_ids: [],
    affected_student_ids: [],
    ...overrides,
  });
  const onSaved = vi.fn(),
    onEdit = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <SubstitutionReview
            changes={changes}
            lessons={[lesson]}
            onClose={vi.fn()}
            onSaved={onSaved}
            onEdit={onEdit}
          />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  return { onSaved, onEdit };
}
it("returns to the editor after a concurrent revision without replaying the write", async () => {
  vi.mocked(substitutionApi.applySubstitution).mockRejectedValue(
    Object.assign(new Error(), { reason: "stale_revision" }),
  );
  const { onSaved, onEdit } = review();
  const apply = () => screen.getByRole("button", { name: "Potvrdit změnu" });
  await waitFor(() => expect(apply().hasAttribute("disabled")).toBe(false));
  fireEvent.click(apply());
  fireEvent.click(await screen.findByRole("button", { name: "Obnovit podklady" }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
  expect(substitutionApi.applySubstitution).toHaveBeenCalledExactlyOnceWith({
    body: { changes, expected_revision: "review-1", command_id: expect.any(String) },
  });
  expect(onSaved).not.toHaveBeenCalled();
});

it.each([
  ["expired", { expires_at: new Date(0).toISOString() }],
  ["blocked", { can_apply: false }],
  ["conflicting", { blocking_reasons: ["agenda_conflict"] }],
] satisfies [
  string,
  Partial<SubstitutionPreview>,
][])("prevents writes for a %s preview", async (_, override) => {
  const { onSaved, onEdit } = review(override);
  fireEvent.click(await screen.findByRole("button", { name: "Upravit změnu" }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
  expect(substitutionApi.applySubstitution).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});
