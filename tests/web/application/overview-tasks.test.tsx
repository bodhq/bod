import { TaskPanel } from "@application/overview/components/TaskPanel";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../render";

afterEach(cleanup);

const props = {
  title: "Omluvenky",
  href: "/app/classbook?view=decide",
  linkLabel: "Všechny omluvenky",
  empty: "Bez žádostí",
  retry: vi.fn(),
  getKey: (id: string) => id,
  children: (id: string) => <li>{id}</li>,
};
const ready = { status: "ready", data: ["A", "B", "C", "D"], refreshing: false } as const;

it("keeps the inbox reachable and reveals only the first three requests on demand", () => {
  render(<TaskPanel {...props} collapsible state={ready} />);
  const toggle = screen.getByRole("button", { name: props.title });
  expect(screen.getByRole("link")).toHaveAttribute("href", props.href);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("list")).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")).toContainElement(
    screen.getByRole("list"),
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(toggle);
  expect(screen.queryByRole("list")).toBeNull();
});

it("avoids a dead disclosure during loading or when empty, and preserves full task lists", () => {
  const view = render(<TaskPanel {...props} collapsible state={{ status: "loading" }} />);
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<TaskPanel {...props} collapsible state={{ ...ready, data: [] }} />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("link")).toHaveAttribute("href", props.href);
  view.rerender(<TaskPanel {...props} state={ready} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});
