import { PermanentTimetableSheet } from "@modules/timetable/exports/components/PermanentTimetableSheet";
import { permanentSheet } from "@modules/timetable/exports/permanent-export";
import "@modules/timetable/i18n";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { draft, placement } from "./version-fixture";

const fonts = Object.getOwnPropertyDescriptor(document, "fonts");
const observer = globalThis.ResizeObserver;
let resize: () => void;
const disconnect = vi.fn();
beforeEach(() => {
  Object.defineProperty(document, "fonts", { configurable: true, value: new EventTarget() });
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resize = () => callback([], this);
    }
    disconnect = disconnect;
    observe() {}
    unobserve() {}
  };
});

afterEach(() => {
  cleanup();
  globalThis.ResizeObserver = observer;
  if (fonts) Object.defineProperty(document, "fonts", fonts);
  else Reflect.deleteProperty(document, "fonts");
});

it("keeps both names for identical surnames and prints a shared subject once", () => {
  const data = draft([
    placement("first"),
    placement("second", { teaching_assignment_id: "other" }),
  ]);
  data.assignments.push({
    ...mustExist(data.assignments[0]),
    teaching_assignment_id: "other",
    teacher_id: "other",
    teacher_name: "Eva Nová",
  });
  const sheet = permanentSheet(data, "group", "g", "week-a");
  render(
    <PermanentTimetableSheet
      content={createRef()}
      orientation="portrait"
      sheet={sheet}
      scope="group"
      name="2.A"
      validFrom="2026-09-01"
      validTo="2027-02-01"
    />,
  );
  const table = within(screen.getByRole("table"));
  expect(table.getByText("Jana Nová")).toBeVisible();
  expect(table.getByText("Eva Nová")).toBeVisible();
  expect(table.getAllByText("ČJ")).toHaveLength(1);
  expect(screen.getByRole("article")).toHaveTextContent(/31\.\s*1\.\s*2027/);
});

it.each(["teacher", "room"] as const)("omits the repeated %s in the lesson cell", (scope) => {
  const sheet = permanentSheet(draft(), scope, scope === "teacher" ? "t" : "r", "");
  render(
    <PermanentTimetableSheet
      content={createRef()}
      orientation="portrait"
      sheet={sheet}
      scope={scope}
      name="Rozvrh"
    />,
  );
  const table = screen.getByRole("table");
  expect(table).toHaveTextContent("ČJ");
  expect(table).toHaveTextContent(scope === "teacher" ? "101" : "Nová");
  expect(table).not.toHaveTextContent(scope === "teacher" ? "Nová" : "101");
});

it("fits the limiting dimension, toggles zoom and stops measuring on close", () => {
  const content = createRef<HTMLDivElement>();
  const { unmount } = render(
    <PermanentTimetableSheet
      content={content}
      orientation="portrait"
      sheet={permanentSheet(draft(), "group", "g", "")}
      scope="group"
      name="2.A"
    />,
  );
  const preview = screen.getByRole("region");
  Object.defineProperties(mustExist(content.current), {
    offsetWidth: { value: 800 },
    offsetHeight: { value: 1000 },
  });
  Object.defineProperties(preview, { clientWidth: { value: 600 }, clientHeight: { value: 500 } });
  resize();
  expect(preview.style.getPropertyValue("--preview-fit")).toBe("0.5");
  fireEvent.click(screen.getByRole("button"));
  expect(preview).toHaveAttribute("data-zoomed", "true");
  fireEvent.click(screen.getByRole("button"));
  expect(preview).toHaveAttribute("data-viewer-space", "true");
  disconnect.mockClear();
  unmount();
  expect(disconnect).toHaveBeenCalled();
});
