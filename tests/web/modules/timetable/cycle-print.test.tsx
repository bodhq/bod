import { useTimetablePrint } from "@modules/timetable/exports/hooks/useTimetablePrint";
import "@modules/timetable/i18n";
import { usePlanningLunch } from "@modules/timetable/planning/analysis/hooks/usePlanningLunch";
import { CyclePhaseTrack } from "@modules/timetable/preparation/cycles/components/CyclePhaseTrack";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const mocks = vi.hoisted(() => ({ print: vi.fn(), lunch: vi.fn() }));
vi.mock("@modules/timetable/exports/print-permanent", () => ({
  printPermanentTimetable: mocks.print,
}));
vi.mock("@modules/timetable/planning/analysis/api", () => ({ getPlanningLunch: mocks.lunch }));
afterEach(cleanup);

it("prevents printing an incomplete timetable and permits retry after popup failure", async () => {
  const { result, rerender } = renderHook((ready: boolean) => useTimetablePrint("1.A", ready), {
    initialProps: false,
  });
  const node = document.createElement("div");
  result.current.content.current = node;
  await act(() => result.current.print());
  expect(mocks.print).not.toHaveBeenCalled();
  rerender(true);
  const failure = new Error("print interrupted");
  mocks.print
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(failure)
    .mockResolvedValueOnce(true);
  await act(() => result.current.print());
  expect(mocks.print).toHaveBeenCalledWith(node, "1.A");
  expect(result.current.error).toBeInstanceOf(Error);
  act(() => result.current.clearError());
  expect(result.current.error).toBeNull();
  await act(() => result.current.print());
  expect(result.current.error).toBe(failure);
  await act(() => result.current.print());
  expect(result.current.error).toBeNull();
  expect(result.current.pending).toBe(false);
});

it("queries the chosen week and prioritizes teacher scope over group scope", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mocks.lunch
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(Object.assign(new Error("raw"), { reason: "invalid_lunch_scope" }));
  const { result, rerender } = renderHook(
    ({ group, teacher }) =>
      usePlanningLunch({
        versionId: "v1",
        revision: "r1",
        from: "2023-01-04",
        to: "2023-02-01",
        group,
        teacher,
      }),
    {
      initialProps: { group: "", teacher: "" },
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  expect(result.current.scoped).toBe(false);
  expect(mocks.lunch).not.toHaveBeenCalled();
  rerender({ group: "g", teacher: "" });
  await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
  expect(mocks.lunch).toHaveBeenCalledWith(
    "v1",
    { date_from: "2023-01-02", date_to: "2023-01-09", group_id: "g" },
    expect.anything(),
  );
  rerender({ group: "", teacher: "" });
  act(() => result.current.setChosen("2023-01-15"));
  rerender({ group: "g", teacher: "t" });
  await waitFor(() => expect(result.current.query.isError).toBe(true));
  expect(mocks.lunch).toHaveBeenLastCalledWith(
    "v1",
    { date_from: "2023-01-09", date_to: "2023-01-16", teacher_id: "t" },
    expect.anything(),
  );
  expect(result.current.query.error?.message).toContain("ze stejného školního roku");
});

it("moves and edits a phase without mutating its neighbours and locks published cycles", () => {
  const a = { key: "first", weekId: "a", duration: 1 },
    b = { key: "second", weekId: "b", duration: 2 };
  const model = {
    change: vi.fn(),
    phases: [a, b],
    weeks: [
      { id: "a", code: "A" },
      { id: "b", code: "B" },
    ],
    locked: false,
    save: { isPending: false },
  };
  const view = render(<CyclePhaseTrack model={model} />);
  const [up, down, remove] = screen.getAllByRole("button");
  expect(up).toBeDisabled();
  fireEvent.click(down);
  expect(model.change).toHaveBeenLastCalledWith([b, a]);
  fireEvent.click(remove);
  expect(model.change).toHaveBeenLastCalledWith([b]);
  fireEvent.change(screen.getAllByRole("spinbutton")[1], { target: { value: "5" } });
  expect(model.change).toHaveBeenLastCalledWith([a, { ...b, duration: 5 }]);
  expect(model.phases[1].duration).toBe(2);
  view.rerender(<CyclePhaseTrack model={{ ...model, locked: true }} />);
  expect(screen.getAllByRole("spinbutton")[0]).toBeDisabled();
  expect(down).not.toBeInTheDocument();
});
