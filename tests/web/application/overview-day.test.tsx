import "@application/i18n";
import { DaySchedule } from "@application/overview/components/DaySchedule";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { render } from "../render";

afterEach(cleanup);

const day = "2026-12-28";
const instant = (time: string) => `${day}T${time}:00+01:00`;
const schedule = {
  title: "Dnešní výuka",
  day,
  state: {
    status: "ready",
    refreshing: false,
    data: [
      {
        id: "a",
        title: "Čeština",
        starts: instant("08:00"),
        ends: instant("08:45"),
        recordStatus: "missing",
      },
      {
        id: "b",
        title: "Fyzika",
        starts: instant("09:00"),
        ends: instant("09:45"),
        recordStatus: "draft",
      },
      { id: "c", title: "Matematika", starts: instant("10:00"), ends: instant("10:45") },
    ],
  },
} as const;

it("keeps earlier work reachable without hiding the active lesson when time advances", () => {
  const view = render(<DaySchedule {...schedule} now={Date.parse(instant("09:05"))} />);
  const toggle = screen.getByRole("button", { name: /Proběhlé hodiny: 1/ });
  expect(toggle).toHaveTextContent("Chybějící zápisy: 1");
  expect(screen.queryByText("Čeština")).toBeNull();
  expect(screen.getByText("Fyzika").closest("li")).toHaveAttribute("aria-current", "time");
  view.rerender(<DaySchedule {...schedule} now={Date.parse(instant("09:45"))} />);
  expect(screen.getByText("Fyzika")).toBeVisible();
  expect(screen.queryByText("Právě probíhá")).toBeNull();
  expect(screen.getByText("Následuje").closest("li")).toHaveTextContent("Matematika");
  fireEvent.click(toggle);
  expect(screen.getByText("Čeština")).toBeVisible();
  expect(toggle).toHaveAttribute("aria-expanded", "true");
});

it("keeps the whole day visible when the journal fails or all lessons have ended", () => {
  const view = render(
    <DaySchedule {...schedule} now={Date.parse(instant("09:55"))} issue="journal" />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByText("Následuje")).toBeNull();
  view.unmount();
  render(<DaySchedule {...schedule} now={Date.parse(instant("10:45"))} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByText(/Proběhlé hodiny/)).toBeNull();
});
