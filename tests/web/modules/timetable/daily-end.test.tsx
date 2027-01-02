import "@modules/timetable/i18n";
import { DailyEndEditor } from "@modules/timetable/planning/preferences/components/DailyEndEditor";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

afterEach(cleanup);
it("preserves other weekdays and distinguishes no preference from an inherited end", () => {
  const onChange = vi.fn();
  const props = { priorities: true, disabled: false, onChange };
  const parameters = {
    latest_end: "14:30:00",
    latest_end_by_day: { "2": "13:15" },
    day_weights: { "2": 5 },
  };
  const view = render(<DailyEndEditor {...props} parameters={parameters} />);
  fireEvent.click(screen.getByText(/Výjimka: Pondělí/i));
  expect(onChange).toHaveBeenLastCalledWith("latest_end_by_day", { "1": "14:30", "2": "13:15" });
  fireEvent.click(screen.getByText("Bez časové preference"));
  expect(onChange).toHaveBeenLastCalledWith("latest_end_by_day", { "2": null });
  const weight = screen.getByRole("spinbutton");
  fireEvent.change(weight, { target: { value: "11" } });
  expect(onChange).toHaveBeenCalledTimes(2);
  fireEvent.change(weight, { target: { value: "1" } });
  expect(onChange).toHaveBeenLastCalledWith("day_weights", {});
  fireEvent.click(screen.getByText(/Výjimka: Úterý/i));
  expect(onChange).toHaveBeenLastCalledWith("latest_end_by_day", {});
  view.rerender(
    <DailyEndEditor {...props} parameters={{ ...parameters, latest_end_by_day: { "2": null } }} />,
  );
  expect(screen.getByRole("spinbutton")).toBeDisabled();
});
