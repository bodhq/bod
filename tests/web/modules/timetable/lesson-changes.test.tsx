import "@modules/timetable/i18n";
import {
  AgendaChanges,
  ScheduleLessonChanges,
} from "@modules/timetable/schedule/components/ScheduleLessonDetail";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { regular } from "./schedule-fixture";

afterEach(cleanup);

const changed = {
  ...regular,
  original_teacher_id: "former",
  starts_at: "2026-10-23T09:00:00+02:00",
  ends_at: "2026-10-23T09:45:00+02:00",
};
const schedule = [
  {
    ...regular,
    teacher_id: "former",
    teacher_name: "Petr Malý",
    room_id: "old",
    room_code: "D204",
  },
];

for (const Changes of [AgendaChanges, ScheduleLessonChanges]) {
  it(`${Changes.name} never reconstructs redacted names from other lessons`, () => {
    const { container, rerender } = render(<Changes lesson={changed} schedule={schedule} />);
    expect(container).toHaveTextContent("Petr Malý");
    expect(container).toHaveTextContent("D204");
    const privateLesson = { ...changed, original_teacher_name: null, original_room_name: null };
    rerender(<Changes lesson={privateLesson} schedule={schedule} />);
    expect(container).not.toHaveTextContent("Petr Malý");
    expect(container).not.toHaveTextContent("D204");
    expect(container).toHaveTextContent("Jana Nová");
    expect(container).toHaveTextContent("101");
  });
}

it("replaces all individual change badges with a single cancellation", () => {
  const { container, rerender } = render(<AgendaChanges lesson={changed} schedule={schedule} />);
  for (const label of ["Změna učebny", "Přesun", "Suplování", "08:00", "09:45"])
    expect(container).toHaveTextContent(label);
  rerender(<AgendaChanges lesson={{ ...changed, change_type: "cancelled" }} schedule={schedule} />);
  expect(container).toHaveTextContent(/^Zrušená výuka$/);
});
