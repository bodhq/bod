import "@modules/timetable/i18n";
import { LessonSearch } from "@modules/timetable/schedule/components/LessonSearch";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { extra, regular } from "./schedule-fixture";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const cancelled = {
  ...regular,
  timetable_entry_id: "cancelled",
  change_type: "cancelled" as const,
  subject_name: "Dějepis",
};
const later = { ...extra, subject_name: "Výtvarná výchova" };

function search(prioritizeToday = true) {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-23T08:10:00+02:00"));
  const onChoose = vi.fn();
  render(
    <LessonSearch
      prioritizeToday={prioritizeToday}
      lessons={[later, cancelled, regular]}
      onChoose={onChoose}
      status={() => "Přesun výuky"}
    />,
  );
  return { input: screen.getByRole("searchbox"), onChoose };
}

it("prioritizes live teaching over a cancellation and keeps the initial order during the search", () => {
  const { input, onChoose } = search();
  vi.mocked(Date.now).mockReturnValue(Date.parse(later.starts_at));
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(onChoose).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onChoose).toHaveBeenLastCalledWith(regular);
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(onChoose).toHaveBeenLastCalledWith(later);
});

it("filters without accents, selects the result and ignores Enter on an empty list", () => {
  const { input, onChoose } = search(false);
  fireEvent.change(input, { target: { value: "vytvarna" } });
  expect(screen.queryByText("Dějepis")).toBeNull();
  fireEvent.click(screen.getByText("Výtvarná výchova"));
  expect(onChoose).toHaveBeenCalledWith(later);
  fireEvent.change(input, { target: { value: "neexistuje" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onChoose).toHaveBeenCalledTimes(1);
});

it("moves focus through results and back to the search field", () => {
  const { input } = search();
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(document.activeElement).toHaveTextContent("Český jazyk");
  fireEvent.keyDown(mustExist(document.activeElement), { key: "ArrowDown" });
  expect(document.activeElement).toHaveTextContent("Dějepis");
  fireEvent.keyDown(mustExist(document.activeElement), { key: "ArrowUp" });
  fireEvent.keyDown(mustExist(document.activeElement), { key: "ArrowUp" });
  expect(input).toHaveFocus();
});
