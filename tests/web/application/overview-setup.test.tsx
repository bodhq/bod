import type { User } from "@core/auth/api";

import "@application/i18n";
import { SchoolSetup, SchoolSummary } from "@application/overview/components/SchoolSetup";
import { SchoolAccess, SchoolShortcuts } from "@application/overview/components/SchoolStart";
import { useSchoolSetup } from "@application/overview/hooks/useSchoolSetup";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { recordQueries } from "@core/records/queries";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { resources, workflows } from "../fixtures/catalog";
import { render } from "../render";

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});

const year = { id: "y", starts_on: "2098-09-01", ends_on: "2099-09-01" };
const roster = { class_id: "a", student_id: "p", valid_from: year.starts_on };
const permissions = [
  "school.manage",
  "rooms.manage",
  "timetable.edit",
  "users.manage",
  ...resources.map((item) => item.permission),
];

function setup(changes: Record<string, unknown[]> = {}, grants = permissions, enabled = true) {
  useAuthStore.setState({ user: { id: "admin", permissions: grants } as User });
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const rows: Record<string, unknown[]> = {
    school_years: [year],
    classes: [
      { id: "a", name: "2.A", school_year_id: "y", class_teacher_id: "t" },
      { id: "b", name: "2.B", school_year_id: "other" },
    ],
    class_enrollments: [
      roster,
      roster,
      { ...roster, student_id: "expired", valid_to: year.starts_on },
      { ...roster, student_id: "later", valid_from: "2098-09-02" },
      { ...roster, class_id: "b" },
    ],
    rooms: [{ is_active: true }, { is_active: false }],
    teaching_plans: [{ id: "plan", school_year_id: "y" }],
    timetable_versions: [{ teaching_plan_id: "plan", status: "published" }],
    subjects: [{ id: "s" }],
    teaching_groups: [{ school_year_id: "y" }],
    ...changes,
  };
  for (const resource of resources) {
    client.setQueryData<unknown[]>(recordQueries.all(resource).queryKey, rows[resource.id] ?? []);
  }
  client.setQueryData<unknown[]>(recordQueries.directory().queryKey, [
    { id: "account", person_id: "p", is_active: true, roles: ["student"] },
    { id: "former", is_active: false, roles: ["student", "teacher"] },
    { id: "t", is_active: true, roles: ["teacher"] },
  ]);
  return renderHook(() => useSchoolSetup(enabled), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>{children}</RecordCatalogProvider>
      </QueryClientProvider>
    ),
  }).result.current;
}

it("uses the first day of a future year, distinct pupils and active accounts", () => {
  const view = setup();
  expect(view.snapshot).toBe(year.starts_on);
  expect(view.sizes).toEqual([{ id: "a", name: "2.A", size: 1 }]);
  expect(view.counts).toEqual({ enrolled: 1, teachers: 1, classes: 1, rooms: 1 });
  expect(view.unassigned).toBe(0);
  expect(view.steps).toHaveLength(8);
  expect(view.steps.filter((step) => !step.done)).toEqual([]);
});

it("does not accept an unrelated publication or a class missing its teacher and pupils", () => {
  const view = setup({
    timetable_versions: [{ teaching_plan_id: "old", status: "published" }],
    classes: [{ id: "a", name: "2.A", school_year_id: "y" }],
    class_enrollments: [],
  });
  expect(view.noTeacher).toBe(1);
  expect(view.unassigned).toBe(1);
  expect(view.steps.filter((step) => !step.done).map((step) => step.id)).toEqual([
    "classes",
    "timetable",
  ]);
});

it("uses the last included date of a closed year and prompts only when no year exists", () => {
  const view = setup({
    school_years: [{ ...year, starts_on: "2001-09-01", ends_on: "2002-09-01" }],
  });
  expect(view.snapshot).toBe("2002-08-31");
  expect(view.needsFirstYear).toBe(false);
  expect(setup({ school_years: [] }).needsFirstYear).toBe(true);
});

it.each([true, false])("limits setup to available permissions when enabled=%s", (enabled) => {
  const view = setup({}, ["users.manage"], enabled);
  expect(view.steps.map((step) => step.id)).toEqual(enabled ? ["teachers", "students"] : []);
  expect(view.sizes).toEqual([]);
  expect(view.counts.enrolled).toBeUndefined();
  expect(view.canCheckAssignments).toBe(false);
  expect(view.needsFirstYear).toBe(false);
});

it("routes the next setup step to the missing year and then to incomplete classes", () => {
  const initial = setup({ school_years: [] });
  const view = render(<SchoolSetup model={initial} />);
  expect(screen.getByRole("link", { name: "Založit školní rok" })).toHaveAttribute(
    "href",
    initial.steps[0]?.href,
  );
  const missing = setup({ class_enrollments: [] });
  view.rerender(<SchoolSetup model={missing} />);
  expect(screen.getByRole("link", { name: "Připravit třídy" })).toHaveAttribute(
    "href",
    missing.steps.find((step) => step.id === "classes")?.href,
  );
  view.rerender(<SchoolSetup model={setup()} />);
  expect(screen.getByText("Příprava školy dokončena")).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
});
it("links class counts to the selected school year and hides them when disabled", () => {
  const model = setup({ school_years: [{ ...year, name: "2098/99" }] });
  const view = render(<SchoolSummary model={model} sizes />);
  const href = screen.getByRole("link", { name: /2.A/ }).getAttribute("href");
  expect(href).toContain("schoolYear=y");
  expect(href).toContain("record=a");
  view.rerender(<SchoolSummary model={model} sizes={false} />);
  expect(screen.queryByText("2.A")).toBeNull();
  view.rerender(<SchoolSummary model={{ ...model, error: new Error() }} sizes />);
  expect(view.container).toBeEmptyDOMElement();
});
it("limits school shortcuts to authorized sections", () => {
  setup({}, ["users.manage"]);
  const view = render(
    <>
      <SchoolAccess />
      <SchoolShortcuts />
    </>,
  );
  expect(screen.getByRole("link", { name: "Nastavit oprávnění" })).toHaveAttribute(
    "href",
    expect.stringContaining("section=roles"),
  );
  expect(view.container.querySelector('a[href*="section=accounts"]')).toBeVisible();
  expect(view.container.querySelector('a[href*="section=audit"]')).toBeNull();
});
