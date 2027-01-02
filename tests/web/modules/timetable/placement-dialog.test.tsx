import type { ComponentProps } from "react";

import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { PlacementDialog } from "@modules/timetable/planning/editor/components/PlacementDialog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";
import { first, second } from "./schedule-fixture";
import { placement } from "./version-fixture";

const entry = placement("one", { room_id: "lab" });
const other = placement("other", { teaching_assignment_id: "physics", room_id: "lab" });
const assignments = [
  { id: "czech", teacher_id: "teacher", group_id: "a" },
  { id: "physics", teacher_id: "second", group_id: "b" },
];
const context = {
  from: "2026-09-01",
  to: "2027-07-01",
  membershipAvailable: true,
  groups: ["a", "b"].map((id) => ({ id, membership_mode: "explicit" })),
  enrollments: [],
  memberships: [],
  slots: [first, second],
  rooms: [{ id: "lab", name: "Laboratoř", capacity: 20, is_active: true }],
};

function open(options: Partial<ComponentProps<typeof PlacementDialog>> = {}) {
  const save = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <PlacementDialog
          initial={entry}
          assignments={assignments}
          choices={assignments}
          weekLabel="A"
          progressFor={() => ({ required: 1, remaining: 1, placed: 0 })}
          entries={[]}
          blockMembers={[]}
          context={context}
          roomsAvailable
          label={(row) => String(row.id)}
          subject={(row) => String(row.id)}
          preferredTime=""
          onClose={close}
          onSave={save}
          {...options}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { save, close };
}

afterEach(cleanup);
const review = () => screen.getByRole("button", { name: "Zkontrolovat změnu" });

it.each([
  ["room", other],
  ["teacher", { ...other, room_id: null, teaching_assignment_id: "czech" }],
])("prevents review of a %s collision", (_, collision) => {
  const { save } = open({ entries: [collision] });
  expect(screen.getByText("Umístění má kolizi")).toBeVisible();
  expect(review()).toBeDisabled();
  fireEvent.click(review());
  expect(save).not.toHaveBeenCalled();
});

it("warns about missing membership without treating a different cycle week as occupied", async () => {
  const { save } = open({
    entries: [{ ...other, cycle_week_id: "week-b" }],
    context: { ...context, membershipAvailable: false },
  });
  expect(screen.getByText("Překryvy žáků nejsou ověřené")).toBeVisible();
  fireEvent.click(review());
  await waitFor(() => expect(save).toHaveBeenCalledWith(entry, [entry]));
});

it.each([true, false])("does not submit an unchanged lesson, locked %s", (locked) => {
  const initial = { ...entry, is_locked: locked };
  open({ initial, existing: initial, entries: [initial] });
  expect(review()).toBeDisabled();
});

it("preserves entry identity when changing the day", async () => {
  const { save } = open({ existing: entry, entries: [entry] });
  fireEvent.click(screen.getByText(/^po$/i));
  fireEvent.click(review());
  const moved = { ...entry, day_of_week: 1 };
  await waitFor(() => expect(save).toHaveBeenCalledWith(moved, [moved]));
});

it("sends a complete double lesson for review and warns about extra workload", async () => {
  const { save } = open({ assignments: [{ ...assignments[0], consecutive_periods: 2 }] });
  expect(screen.getByText(/Překročíte týdenní dotaci/)).toBeVisible();
  fireEvent.click(review());
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(entry, [
      entry,
      expect.objectContaining({
        time_slot_id: second.id,
        room_id: "lab",
        teaching_assignment_id: "czech",
      }),
    ]),
  );
});

it("blocks a double lesson starting in the last slot", () => {
  open({
    initial: { ...entry, time_slot_id: second.id },
    assignments: [{ ...assignments[0], consecutive_periods: 2 }],
  });
  expect(screen.getByRole("alert")).toBeVisible();
  expect(review()).toBeDisabled();
});
