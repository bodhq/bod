import { useCommandSession } from "@core/api/hooks/useDomainCommand";
import { useAuthStore } from "@core/auth/store";
import { modulePage } from "@core/modules/module-page";
import { DataTable } from "@core/ui/layout/DataTable";
import { definition } from "@modules/calendar/module";
import { cleanup, renderHook, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

afterEach(cleanup);

it("loads a module view only when mounted and reuses the loaded component", async () => {
  const load = vi.fn(async () => () => <h1>Calendar</h1>);
  const { path, component: Page } = modulePage(
    { ...definition, loading: () => <span>Loading calendar</span> },
    load,
  );
  expect(path).toBe(definition.navigation.href);
  expect(load).not.toHaveBeenCalled();
  const first = render(<Page />);
  expect(screen.getByText("Loading calendar").closest("[aria-hidden]")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(await screen.findByRole("heading", { name: "Calendar" })).toBeVisible();
  first.unmount();
  render(<Page />);
  expect(screen.getByRole("heading", { name: "Calendar" })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
});

it("retains table semantics and hides placeholder rows from readers", () => {
  const props = {
    label: "Scores",
    rows: [{ name: "Eva", value: 0 }],
    getKey: (row: { name: string }) => row.name,
    columns: [
      { key: "name", label: "Name", render: (row: { name: string }) => row.name },
      {
        key: "value",
        label: "Points",
        numeric: true,
        render: (row: { value: number }) => row.value,
      },
    ],
  };
  const { rerender } = render(<DataTable {...props} pending />);
  const table = within(screen.getByRole("table", { name: "Scores", busy: true }));
  expect(table.getAllByRole("row")).toHaveLength(1);
  rerender(<DataTable {...props} actions={() => "Edit"} rowDetail={() => "Details"} />);
  expect(table.getByRole("rowheader", { name: "Eva" })).toHaveAttribute("scope", "row");
  expect(table.getByRole("columnheader", { name: "Points" })).toHaveAttribute(
    "data-numeric",
    "true",
  );
  expect(table.getByRole("cell", { name: "0" })).toHaveAttribute("data-numeric", "true");
  expect(table.getByRole("cell", { name: "Details" })).toHaveAttribute("colspan", "3");
  rerender(<DataTable {...props} rows={[]} />);
  expect(table.queryByRole("cell")).toBeNull();
});

it("rejects a stale command even when its original view rerenders", () => {
  const { sessionVersion } = useAuthStore.getState();
  const { result, rerender } = renderHook(useCommandSession);
  const check = result.current;
  expect(check).not.toThrow();
  try {
    useAuthStore.setState({ sessionVersion: sessionVersion + 1 });
    rerender();
    expect(result.current).toBe(check);
    expect(check).toThrow(expect.objectContaining({ status: 409 }));
  } finally {
    useAuthStore.setState({ sessionVersion });
  }
});
