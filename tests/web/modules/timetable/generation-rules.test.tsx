import type { User } from "@core/auth/api";
import type { ComponentProps } from "react";

import { useAuthStore } from "@core/auth/store";
import { GenerationRuleSummary } from "@modules/timetable/planning/generation/components/GenerationRuleSummary";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";
import { readTimetable } from "./query-fixture";

const rules = {
  lunch_break: {
    group_id: "2.A",
    duration_minutes: 25,
    window_start: "11:00:00",
    window_end: "13:45:00",
  },
  minimize_gaps: { scope: "both", max_gaps: 2, student_weight: 3 },
  avoid_late_ends: {
    scope: "student",
    latest_end: "15:30:00",
    penalty_mode: "quarter_hours",
    latest_end_by_day: { 1: "14:00:00", 3: null },
    day_weights: { 1: 2 },
  },
  teacher_time: {
    teacher_id: "Nová",
    preferred_days: [1, 3],
    earliest_start: "09:15",
    latest_end: "13:00",
  },
  prefer_near_office: { teacher_id: "Malá", office_room_id: "D102", max_distance: 4 },
  prefer_room: { teaching_assignment_id: "a", room_id: "Knihovna" },
  minimize_transfers: { scope: "teacher" },
  spread_subjects: { subject_id: "Fyzika", max_periods_per_day: 2, min_day_distance: 3 },
};
afterEach(() => useAuthStore.setState({ user: null }));

function summary() {
  useAuthStore.setState({ user: { id: "planner", permissions: ["timetable.edit"] } as User });
  const edit = vi.fn();
  const model = {
    version: { id: "v" },
    assignments: [{ id: "a" }],
    label: () => "Četba",
    name: (id: string) => id,
  } as unknown as ComponentProps<typeof GenerationRuleSummary>["model"];
  const { wrapper } = readTimetable({
    "/api/v1/timetable/preference-defaults": () => ({
      rules: Object.keys(rules).map((code) => ({
        code,
        enforcement: code === "lunch_break" ? "required" : "soft",
      })),
    }),
    "/api/v1/timetable/timetable-preferences": () => [
      ...Object.entries(rules).map(([code, parameters]) => ({
        id: code,
        code,
        parameters,
        weight: 1,
        timetable_version_id: "v",
      })),
      {
        id: "old",
        code: "prefer_room",
        weight: 1,
        timetable_version_id: "other",
        parameters: { room_id: "Mimo verzi" },
      },
      {
        id: "off",
        code: "prefer_room",
        weight: 0,
        timetable_version_id: "v",
        parameters: { room_id: "Vypnuto" },
      },
    ],
  });
  const { container } = render(<GenerationRuleSummary model={model} onEdit={edit} />, { wrapper });
  return { edit, container };
}

it("shows only enabled rules from the edited timetable with readable scope and times", async () => {
  const { edit, container } = summary();
  await screen.findByText(/25 min souvisle/);
  expect(container).toHaveTextContent("2.A Žáci: 25 min souvisle mezi 11:00 a 13:45");
  expect(container).toHaveTextContent("Nová");
  expect(container).toHaveTextContent("od 09:15 do 13:00");
  expect(container).toHaveTextContent("D102, cílová vzdálenost: 4");
  expect(container).toHaveTextContent("Četba Knihovna");
  expect(container).toHaveTextContent("Fyzika Cílový počet hodin denně: 2, odstup ve dnech: 3");
  expect(container).not.toHaveTextContent(/Mimo verzi|Vypnuto/);
  fireEvent.click(screen.getByRole("button", { name: "Upravit pravidla" }));
  expect(edit).toHaveBeenCalledOnce();
});

it("keeps daily exceptions and student priorities visible in the generator", async () => {
  const { container } = summary();
  await screen.findByText(/preferovaný konec do 15:30/);
  expect(container).toHaveTextContent("14:00");
  expect(container).toHaveTextContent("Bez časové preference");
  expect(container).toHaveTextContent("důležitost 2");
  expect(container).toHaveTextContent("Žáci i učitelé: cílový počet oken: 2");
  expect(container).toHaveTextContent("Přednost souvislého dne žáků");
});
