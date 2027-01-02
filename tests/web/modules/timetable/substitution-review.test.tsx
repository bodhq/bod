import type { LessonChangesCreate, SubstitutionPreview } from "@bod/api-client/types.gen";

import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { substitutionApi } from "@modules/timetable/substitution/api";
import { directPreviewMatches } from "@modules/timetable/substitution/requests/comparison";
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
  ["missing deadline", { expires_at: "" }],
  ["invalid deadline", { expires_at: "invalid" }],
  ["blocked", { can_apply: false }],
  ["conflicting", { blocking_reasons: ["agenda_conflict"] }],
] satisfies [
  string,
  Partial<SubstitutionPreview>,
][])("prevents writes for a %s preview", async (_, override) => {
  const { onSaved, onEdit } = review(override);
  await screen.findByRole("button", { name: "Upravit změnu" });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Potvrdit změnu" })).toBeNull());
  fireEvent.click(await screen.findByRole("button", { name: "Upravit změnu" }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
  expect(substitutionApi.applySubstitution).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it.each([
  ["teacher changed", { before: [{ ...lesson, teacher_id: "other" }] }],
  ["room changed", { before: [{ ...lesson, room_id: "other" }] }],
  [
    "wrong occurrence",
    { after: [{ ...lesson, lesson_occurrence_id: "other", change_type: "cancelled" }] },
  ],
  ["incomplete result", { after: [] }],
  ["different action", { after: [{ ...lesson }] }],
] satisfies [
  string,
  Partial<SubstitutionPreview>,
][])("requires a fresh review when the preview changed: %s", async (_, preview) => {
  const { onEdit } = review(preview);
  fireEvent.click(await screen.findByRole("button", { name: "Obnovit podklady" }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
  expect(substitutionApi.applySubstitution).not.toHaveBeenCalled();
});

it("matches reordered occurrences by identity across time zones and verifies replacement values", () => {
  const other = { ...lesson, lesson_occurrence_id: "second", timetable_entry_id: "second-entry" };
  const edit: LessonChangesCreate = {
    lesson_occurrence_id: "second",
    change_type: "modified",
    replacement_teacher_id: "sub",
    room_changed: true,
    replacement_room_id: null,
  };
  const updated = { ...other, teacher_id: "sub", room_id: null };
  const preview: SubstitutionPreview = {
    before: [other, { ...lesson, starts_at: new Date(lesson.starts_at).toISOString() }],
    after: [updated, { ...lesson, change_type: "cancelled" }],
    can_apply: true,
    revision: "review",
    expires_at: new Date(Date.now() + 900000).toISOString(),
    issues: [],
    affected_teacher_ids: [],
    affected_student_ids: [],
  };
  const matches = () => directPreviewMatches([...changes, edit], [lesson, other], preview);
  expect(matches()).toBe(true);
  preview.after[0] = { ...updated, room_id: "wrong" };
  expect(matches()).toBe(false);
  preview.after[0] = { ...updated, teacher_id: "wrong" };
  expect(matches()).toBe(false);
  expect(directPreviewMatches([edit, edit], [other], preview)).toBe(false);
});

it.each([
  false,
  true,
])("shows the room collision and requires a correction even when can_apply is %s", async (can_apply) => {
  const { onEdit } = review({
    can_apply,
    issues: [{ code: "room_collision", severity: "error", room_id: "room", message: "conflict" }],
  });
  await screen.findAllByText(/Učebna je ve stejnou dobu obsazená/);
  expect(screen.queryByRole("button", { name: "Potvrdit změnu" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Upravit změnu" }));
  await waitFor(() => expect(onEdit).toHaveBeenCalledWith([]));
  expect(substitutionApi.applySubstitution).not.toHaveBeenCalled();
});

it("retains the command after a lost response and ignores repeated clicks during retry", async () => {
  const apply = vi.mocked(substitutionApi.applySubstitution);
  const retry = Promise.withResolvers<Awaited<ReturnType<typeof apply>>>();
  apply.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockReturnValueOnce(retry.promise);
  const { onSaved } = review();
  const button = () => screen.getByRole("button", { name: "Potvrdit změnu" });
  await waitFor(() => expect(button().hasAttribute("disabled")).toBe(false));
  fireEvent.click(button());
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(button().hasAttribute("disabled")).toBe(false));
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(button());
  fireEvent.click(button());
  await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
  expect(apply.mock.calls[1]).toEqual(apply.mock.calls[0]);
  const body = apply.mock.calls[0]?.[0].body;
  if (!body) throw new Error("Missing substitution command");
  expect(body).toEqual({ changes, expected_revision: "review-1", command_id: expect.any(String) });
  retry.resolve({ changes: [], command_id: body.command_id, revision: "review-2" });
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(apply).toHaveBeenCalledTimes(2);
});

it("validates the target day and both bells in school time across a DST change", () => {
  const change: LessonChangesCreate = {
    lesson_occurrence_id: "lesson",
    change_type: "modified",
    replacement_date: "2026-11-02",
    replacement_time_slot_id: "next",
  };
  const after = { ...lesson, starts_at: "2026-11-02T08:00:00Z", ends_at: "2026-11-02T08:45:00Z" };
  const preview: SubstitutionPreview = {
    before: [{ ...lesson }],
    after: [after],
    can_apply: true,
    revision: "r1",
    expires_at: new Date(Date.now() + 900000).toISOString(),
    issues: [],
    affected_teacher_ids: [],
    affected_student_ids: [],
  };
  const slot = { id: "next", from: "09:00", to: "09:45" };
  const matches = () => directPreviewMatches([change], [lesson], preview, slot);
  expect(matches()).toBe(true);
  for (const override of [
    { starts_at: "2026-11-03T08:00:00Z" },
    { starts_at: "2026-11-02T07:00:00Z" },
    { ends_at: "2026-11-02T08:40:00Z" },
    { ends_at: "invalid" },
  ]) {
    preview.after = [{ ...after, ...override }];
    expect(matches()).toBe(false);
  }
  preview.after = [after];
  expect(directPreviewMatches([change], [lesson], preview, { ...slot, id: "other" })).toBe(false);
  expect(directPreviewMatches([change], [lesson], preview)).toBe(false);
  preview.after = [
    { ...after, starts_at: "2026-11-02T07:00:00Z", ends_at: "2026-11-02T07:45:00Z" },
  ];
  expect(
    directPreviewMatches([{ ...change, replacement_time_slot_id: null }], [lesson], preview),
  ).toBe(true);
});
