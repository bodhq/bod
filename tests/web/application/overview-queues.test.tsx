import "@application/i18n";
import { Deadlines } from "@application/overview/components/Deadlines";
import { ExcusePanel } from "@application/overview/components/ExcuseTasks";
import { OverviewSettings } from "@application/overview/components/OverviewSettings";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../must-exist";
import { render } from "../render";

const work = vi.hoisted(() => vi.fn());
vi.mock("@core/notifications/hooks/useWorkOverview", () => ({ useWorkOverview: work }));
vi.mock("@application/hooks/useModuleLink", () => ({
  useModuleLink: () => (id: string, query: string) => "/app/" + id + "?" + query,
}));
afterEach(cleanup);

it("prioritizes actionable deadlines and collapses the optional panel after completion", () => {
  const closed = {
    title: "Dotazník",
    source_type: "form",
    source_id: "f",
    action_available: false,
    due_at: "2026-04-04T10:00:00Z",
  };
  const returned = {
    ...closed,
    title: "Sloh",
    source_type: "assignment",
    source_id: "a",
    action_available: true,
    due_at: "2026-04-05T10:00:00Z",
    state: "returned",
  };
  const overview = (items: unknown[]) => ({
    work: { status: "success", isSuccess: true, data: { providers: [{ items }] } },
    href: ({ source_id }: { source_id: string }) => "/app/tasks/" + source_id,
  });
  work.mockReturnValue(overview([closed, returned]));
  const view = render(<Deadlines parent hideEmpty />);
  expect(screen.getByText("Vráceno k opravě")).toBeVisible();
  expect(
    [...view.container.querySelectorAll('a[href^="/app/tasks/"]')].map((a) =>
      a.getAttribute("href"),
    ),
  ).toEqual(["/app/tasks/a", "/app/tasks/f"]);
  work.mockReturnValue(overview([]));
  view.rerender(<Deadlines parent hideEmpty />);
  expect(view.container).toBeEmptyDOMElement();
});

it("totals pending hours separately from advance notices and links to the correct request", () => {
  const request = {
    id: "a/b",
    student_name: "Jana",
    created_at: "2026-04-03T10:00:00Z",
    starts_at: "2026-04-03T09:00:00Z",
    pending_count: 3,
  };
  const state = {
    status: "ready" as const,
    data: [
      request,
      { ...request, id: "b", student_name: "Petr", pending_count: 0, announced_from: "2026-04-06" },
    ],
  };
  const view = render(<ExcusePanel state={state} retry={vi.fn()} collapsible={false} />);
  expect(screen.getByText(/Hodin k posouzení: 3/)).toBeVisible();
  expect(screen.getByText("Oznámená absence")).toBeVisible();
  expect(view.container.querySelector('a[href$="request=a%2Fb"]')).toBeTruthy();
  view.rerender(<ExcusePanel state={{ status: "ready", data: [] }} retry={vi.fn()} collapsible />);
  expect(view.container).toBeEmptyDOMElement();
});

it("keeps hidden content separate from pinned modules and confirms reset", async () => {
  const update = vi.fn(),
    toggle = vi.fn(),
    reset = vi.fn();
  const model = {
    catalog: [],
    split: true,
    links: [{ id: "school", title: "Škola" }],
    available: [{ id: "day", label: "Můj den" }],
    preferences: {
      values: {
        compact: false,
        glass: true,
        layout: "columns",
        sideFirst: false,
        hidden: [],
        pins: [],
      },
      customized: true,
      update,
      toggle,
      reset,
    },
  };
  render(
    <ConfirmProvider>
      <OverviewSettings model={model} onClose={vi.fn()} />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByText("Úsporné záhlaví"));
  expect(update).toHaveBeenCalledWith({ compact: true });
  fireEvent.click(screen.getByText("Obsah"));
  fireEvent.click(screen.getByText("Můj den"));
  expect(toggle).toHaveBeenCalledWith("hidden", "day", true);
  fireEvent.click(screen.getByText("Připnuté agendy"));
  fireEvent.click(screen.getByText("Škola"));
  expect(toggle).toHaveBeenCalledWith("pins", "school", true);
  fireEvent.click(screen.getByText("Obnovit přehled"));
  expect(reset).not.toHaveBeenCalled();
  expect(await screen.findByText("Obnovit výchozí přehled?")).toBeVisible();
  fireEvent.click(mustExist(screen.getAllByText("Obnovit přehled").at(-1)));
  expect(reset).toHaveBeenCalledOnce();
});
