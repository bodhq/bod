import type { GenerationResult, GenerationPreview as Proposal } from "@bod/api-client";
import type { ComponentProps } from "react";

import { GenerationPreview } from "@modules/timetable/planning/generation/components/GenerationPreview";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { render } from "../../render";
import { readTimetable } from "./query-fixture";
import { common, second } from "./schedule-fixture";
import { draft, placement } from "./version-fixture";

const quality = { gap_penalty: 0, late_end_penalty: 0, soft_penalty: 0 };
const before = draft([placement("term")]);
const after = draft([
  placement("term", { time_slot_id: second.id, day_of_week: 3, room_code: "D202" }),
]);
const result: GenerationResult = {
  checked_rules: [],
  complete: true,
  differences: [],
  issues: [],
  replacements: [],
  score_breakdown: [],
  soft_penalty: 0,
  unsupported_rules: [],
  verification_complete: true,
};

function setup(changes: Partial<Proposal> = {}) {
  const proposal: Proposal = {
    before,
    after,
    before_quality: quality,
    after_quality: quality,
    current_revision: before.revision,
    input_revision: before.revision,
    run_id: "run",
    result_revision: "new",
    issues: [],
    groups: [{ id: "g", name: "2.A", scope_ids: ["g"], source_class_id: null }],
    ...changes,
  };
  const { wrapper, calls } = readTimetable({
    "/api/v1/timetable/generation-runs/run/preview": () => proposal,
  });
  const model = {
    version: before.version,
    data: { overview: before },
    week: before.cycle_weeks[0],
    groupId: "",
    teacherId: "",
    name: () => "",
    context: {},
    preferredTime: () => false,
    candidate: vi.fn(),
  } as unknown as ComponentProps<typeof GenerationPreview>["model"];
  const loaded = vi.fn();
  render(
    <GenerationPreview
      model={model}
      runId="run"
      result={result}
      resultRevision="new"
      active={false}
      onLoaded={loaded}
      attempt={1}
    />,
    { wrapper },
  );
  return { calls, loaded, proposal };
}

it("finds a moved lesson by room, opens its new time and compares both timetable sides", async () => {
  const { loaded, proposal } = setup();
  await screen.findByText("Připravenost návrhu");
  expect(loaded).toHaveBeenCalledWith(proposal);
  fireEvent.click(screen.getByText("Změny (1)"));
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "Fyzika" } });
  expect(screen.getByText(/Zadanému hledání neodpovídá/)).toBeVisible();
  fireEvent.click(screen.getByText("Zobrazit všechny změny"));
  expect(search).toHaveValue("");
  fireEvent.change(search, { target: { value: "D202" } });
  fireEvent.click(screen.getByText("Ukázat hodinu"));
  const detail = await screen.findByRole("dialog", { name: common.subject_name });
  expect(within(detail).getByText("D202")).toBeVisible();
  fireEvent(detail, new Event("cancel", { cancelable: true }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByText("Původní"));
  expect(screen.getByText("101")).toBeVisible();
  fireEvent.click(screen.getByText("Kontrola návrhu"));
  expect(screen.getByText("Kontrola nenašla další problémy")).toBeVisible();
});

it("keeps an archived proposal visible until the user fetches its replacement", async () => {
  const { proposal, calls } = setup({ result_revision: "old" });
  await screen.findByText(/K dispozici je novější návrh/);
  expect(screen.getByText("Kontrola při sestavení")).toBeVisible();
  proposal.result_revision = "new";
  fireEvent.click(screen.getByText("Načíst aktuální návrh"));
  await screen.findByText("Připravenost návrhu");
  expect(calls).toHaveLength(2);
  expect(screen.queryByText(/K dispozici je novější návrh/)).toBeNull();
});

it("orders transfer pairs by teaching time and counts the same students once", async () => {
  const issue = {
    code: "room_transfer",
    message: "transfer",
    severity: "warning",
    penalty: 2,
    entry_ids: ["later", "earlier"],
    student_ids: ["student1", "student2"],
  } as const;
  setup({
    after: draft([
      placement("later", { time_slot_id: second.id, room_code: "D202", room_id: "r2" }),
      placement("earlier"),
    ]),
    issues: [0, 1].map(() => ({
      ...issue,
      entry_ids: [...issue.entry_ids],
      student_ids: [...issue.student_ids],
    })),
  });
  const action = await screen.findByRole("button", { name: "Ukázat přesuny" });
  const section = action.closest("section[tabindex]") as HTMLElement;
  section.scrollIntoView = vi.fn();
  fireEvent.click(action);
  await waitFor(() => expect(section.scrollIntoView).toHaveBeenCalled());
  expect(screen.getByText(/z učebny 101 do D202/)).toBeVisible();
  expect(screen.getByText("2 žáci")).toBeVisible();
  expect(screen.getByText("Na přesun je 15 min")).toBeVisible();
});

it("does not deliver another version to the acceptance flow", async () => {
  const { loaded } = setup({ after: { ...after, version: { ...after.version, id: "other" } } });
  await screen.findByRole("alert");
  expect(loaded).not.toHaveBeenCalled();
});
