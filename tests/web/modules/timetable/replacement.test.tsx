import type { ReplacementPreview, VersionOverview } from "@bod/api-client";

import "@modules/timetable/i18n";
import { ReplacePublishedButton } from "@modules/timetable/planning/versions/components/ReplacePublishedDialog";
import { useReplacement } from "@modules/timetable/planning/versions/hooks/useReplacement";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { lesson } from "../../../../modules/timetable/web/tests/lesson";
import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { draft } from "./version-fixture";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), write: vi.fn(), confirm: vi.fn() }));
vi.mock("@bod/api-client/sdk.gen", async (original) => ({
  ...(await original<typeof import("@bod/api-client/sdk.gen")>()),
  replacementPreviewApiV1TimetableTimetableVersionsVersionIdReplacementPreviewGet: api.get,
  replacementPreviewWithMappingsApiV1TimetableTimetableVersionsVersionIdReplacementPreviewPost:
    api.post,
}));
vi.mock("@core/records/api", async (original) => ({
  ...(await original<typeof import("@core/records/api")>()),
  request: api.write,
}));
vi.mock("@core/ui/overlays/ConfirmProvider", async (original) => ({
  ...(await original<typeof import("@core/ui/overlays/ConfirmProvider")>()),
  useConfirm: () => api.confirm,
}));
vi.mock("@core/records/hooks/useRecordOptions", () => ({
  useRecordOptions: (key: string) => ({
    rows:
      key === "teaching_plans"
        ? [{ id: "plan", school_year_id: "year" }]
        : [
            ...["old", "second"].map((id) => ({
              id,
              status: "published",
              teaching_plan_id: "plan",
            })),
            { id: "draft", status: "draft", teaching_plan_id: "plan" },
            {
              id: "expired",
              status: "published",
              teaching_plan_id: "plan",
              valid_to: "2026-09-01",
            },
            { id: "unrelated", status: "published", teaching_plan_id: "elsewhere" },
          ],
  }),
}));
const overview = {
  version: { id: "next", valid_from: "2026-09-01" },
  plan: { school_year_id: "year" },
} as VersionOverview;
const target = { ...lesson, timetable_entry_id: "next-entry", lesson_occurrence_id: null };
const transfer = {
  lesson_occurrence_id: "lesson",
  source_entry_id: "entry",
  source_scheduled_date: lesson.scheduled_date,
  timetable_entry_id: target.timetable_entry_id,
  scheduled_date: target.scheduled_date,
};

function response(overrides: Partial<ReplacementPreview> = {}) {
  return {
    response: new Response(),
    data: {
      original: { id: "old" },
      replacement: overview.version,
      revision: "r1",
      preview_revision: "p1",
      can_confirm: true,
      replaced_lessons: [lesson],
      replacement_lessons: [target],
      transferred_lessons: [{ ...target, lesson_occurrence_id: "lesson" }],
      occurrence_transfers: [transfer],
      retired_lessons: [],
      mapping_candidates: [],
      publication_issues: [],
      confirmation_reasons: [],
      ...overrides,
    },
  };
}

function open() {
  const client = new QueryClient();
  const close = vi.fn();
  const { result } = renderHook(() => useReplacement(overview, close), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { result, close };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  ["incorrect source version", { original: { ...overview.version, id: "wrong" } }],
  ["incorrect replacement", { replacement: { ...overview.version, id: "wrong" } }],
  [
    "wrong subject",
    { transferred_lessons: [{ ...target, lesson_occurrence_id: "lesson", subject_id: "music" }] },
  ],
  [
    "wrong class",
    { transferred_lessons: [{ ...target, lesson_occurrence_id: "lesson", group_id: "2" }] },
  ],
  ["missing history", { occurrence_transfers: [], transferred_lessons: [] }],
  ["missing target", { replacement_lessons: [] }],
  [
    "a room conflict",
    {
      publication_issues: [
        {
          code: "RESOURCE_CONFLICT",
          message: "Kontrola",
          reason: "room_collision",
          context: { resource: "timetable_entries", timetable_version_id: "next" },
        },
      ],
    },
  ],
  ["a blocking reason", { confirmation_reasons: ["history_requires_mapping"] }],
  ["wrong date", { occurrence_transfers: [{ ...transfer, scheduled_date: "2026-09-08" }] }],
  ["duplicate transfer", { occurrence_transfers: [transfer, transfer] }],
] satisfies [
  string,
  Partial<ReplacementPreview>,
][])("rejects a confirmable preview with %s", async (_, changes) => {
  api.get.mockResolvedValue(response(changes));
  const { result } = open();
  await waitFor(() => expect(result.current.preview.isPending).toBe(false));
  act(() => result.current.setAcknowledged("p1"));
  act(() => result.current.submit());
  expect(result.current.preview.isError || result.current.outcomes?.incomplete).toBe(true);
  expect(api.write).not.toHaveBeenCalled();
});

it("retries the same publication after losing the response without changing either revision", async () => {
  api.get.mockResolvedValue(response());
  api.write.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({});
  const { result, close } = open();
  await waitFor(() => expect(result.current.preview.isSuccess).toBe(true));
  expect(result.current.choices.map((row) => row.id)).toEqual(["old", "second"]);
  expect(result.current.outcomes?.pairs[0]?.id).toBe("lesson");
  act(() => result.current.setAcknowledged("p1"));
  act(() => result.current.submit());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  expect(close).not.toHaveBeenCalled();
  act(() => result.current.submit());
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(api.write).toHaveBeenCalledTimes(2);
  expect(api.write.mock.calls[0]).toEqual([
    "POST",
    "/api/v1/timetable/timetable-versions/next/replace-published-command",
    {
      body: {
        command_id: expect.any(String),
        expected_revision: "r1",
        expected_preview_revision: "p1",
        original_version_id: "old",
        mappings: [],
        retire_occurrence_ids: [],
      },
    },
  ]);
  expect(api.write.mock.calls[1]).toEqual(api.write.mock.calls[0]);
});

it("keeps changes local until the new date has been reviewed and the transfer acknowledged", async () => {
  const later = { ...target, scheduled_date: "2026-09-14" };
  const candidate = {
    lesson_occurrence_id: "lesson",
    scheduled_date: lesson.scheduled_date,
    timetable_entry_ids: ["next-entry"],
    other_dates_available: true,
  };
  const options = [
    later,
    { ...target, subject_id: "other" },
    { ...target, lesson_occurrence_id: "busy" },
    target,
  ];
  api.get.mockResolvedValue(
    response({ mapping_candidates: [candidate], replacement_lessons: options }),
  );
  const pending = Promise.withResolvers<ReturnType<typeof response>>();
  api.post.mockReturnValue(pending.promise);
  const { result } = open();
  await waitFor(() => expect(result.current.total).toBe(1));
  expect(result.current.page[0]?.options).toEqual([target, later]);
  expect(result.current.page[0]?.automatic).toEqual(target);
  act(() => result.current.setAcknowledged("p1"));
  act(() => result.current.choose("lesson", later));
  expect(result.current.acknowledged).toBe("");
  expect(result.current.preview.isPlaceholderData).toBe(true);
  act(() => result.current.submit());
  expect(api.write).not.toHaveBeenCalled();
  const mapping = {
    lesson_occurrence_id: "lesson",
    scheduled_date: later.scheduled_date,
    timetable_entry_id: later.timetable_entry_id,
  };
  expect(mustExist(api.post.mock.calls[0])[0].body).toEqual({
    original_version_id: "old",
    mappings: [mapping],
    retire_occurrence_ids: [],
  });
  pending.resolve(
    response({
      preview_revision: "p2",
      replacement_lessons: options,
      occurrence_transfers: [{ ...transfer, ...mapping }],
      transferred_lessons: [{ ...later, lesson_occurrence_id: "lesson" }],
    }),
  );
  await waitFor(() => expect(result.current.preview.data?.preview_revision).toBe("p2"));
  expect(result.current.outcomes?.incomplete).toBe(false);
  expect(result.current.page[0]?.value).toBe("next-entry:2026-09-14");
  act(() => result.current.setAcknowledged("p2"));
  act(() => result.current.submit());
  await waitFor(() => expect(api.write).toHaveBeenCalledTimes(1));
  expect(mustExist(api.write.mock.calls[0])[2].body).toMatchObject({
    mappings: [mapping],
    expected_preview_revision: "p2",
  });
});

it("requires consent before discarding a retired occurrence and changing the published source", async () => {
  api.get
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response({ original: { ...overview.version, id: "second" } }));
  api.post.mockResolvedValue(
    response({
      preview_revision: "retire",
      retired_lessons: [lesson],
      occurrence_transfers: [],
      transferred_lessons: [],
    }),
  );
  const { result } = open();
  await waitFor(() => expect(result.current.preview.isSuccess).toBe(true));
  act(() => result.current.choose("lesson", "retire"));
  await waitFor(() => expect(result.current.preview.data?.preview_revision).toBe("retire"));
  expect(result.current.page[0]?.value).toBe("retire");
  expect(result.current.outcomes).toBeNull();
  expect(mustExist(api.post.mock.calls[0])[0].body.retire_occurrence_ids).toEqual(["lesson"]);
  act(() => {
    result.current.setAcknowledged("retire");
    result.current.setOffset(10);
  });
  act(() => result.current.setOriginal("second"));
  expect(result.current.original?.id).toBe("old");
  expect(result.current.dirty).toBe(true);
  act(() => mustExist(api.confirm.mock.calls[0])[0].onConfirm());
  await waitFor(() => expect(result.current.preview.data?.original.id).toBe("second"));
  expect(result.current.acknowledged).toBe("");
  expect(result.current.offset).toBe(0);
  expect(result.current.dirty).toBe(false);
  expect(api.write).not.toHaveBeenCalled();
});

it("blocks a different target even when the response is internally consistent", async () => {
  api.get.mockResolvedValue(response());
  api.post.mockResolvedValue(response({ preview_revision: "ignored" }));
  const { result } = open();
  await waitFor(() => expect(result.current.preview.isSuccess).toBe(true));
  act(() => result.current.choose("lesson", { ...target, scheduled_date: "2026-09-14" }));
  await waitFor(() => expect(result.current.preview.data?.preview_revision).toBe("ignored"));
  expect(result.current.outcomes?.incomplete).toBe(true);
  act(() => result.current.setAcknowledged("ignored"));
  act(() => result.current.submit());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  expect(api.write).not.toHaveBeenCalled();
});

it("only submits the displayed replacement after explicit review", async () => {
  const source = draft();
  api.get.mockResolvedValue({
    ...response(),
    data: {
      ...response().data,
      affected_from: "2026-09-01",
      affected_to: "2027-02-01",
      original: { id: "old", name: "Starý" },
      replacement: { ...overview.version, name: "Nový" },
    },
  });
  api.write.mockResolvedValue({});
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReplacePublishedButton
        overview={{ ...source, version: { ...source.version, id: "next" } }}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Náhled nahrazení"));
  const consent = await screen.findByRole("checkbox", { name: /Zkontroloval/ });
  const button = screen.getByRole("button", { name: "Potvrdit nahrazení" });
  expect(button).toBeDisabled();
  fireEvent.click(consent);
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(api.write).toHaveBeenCalledTimes(1));
  expect(mustExist(api.write.mock.calls[0])[2].body).toMatchObject({
    original_version_id: "old",
    expected_preview_revision: "p1",
    expected_revision: "r1",
  });
});
