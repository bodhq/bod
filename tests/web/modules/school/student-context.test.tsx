import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordScopeProvider } from "@core/records/scope";
import { CandidateRoster } from "@modules/school/groups/inspection/components/CandidateRoster";
import "@modules/school/i18n";
import { StudentDetailsButton } from "@modules/school/students/components/StudentDetails";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };
const manager = { id: "staff", active_role: "admin", permissions: ["school.manage"] } as User;
const context = {
  id: "eva",
  is_active: true,
  on_date: "2027-08-31",
  school_year_id: "year",
  enrollment: { class_name: "1.A", valid_from: interval.start, valid_to: interval.end },
  groups: [{ name: "Angličtina" }, { name: "Sbor" }],
  authorized_contacts: [
    {
      id: "parent",
      name: "Jana Malá",
      email: "jana@example.test",
      phone: "123456789",
      can_read: true,
      can_excuse: false,
    },
  ],
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});

function setup(patch = {}, group?: Record<string, string>, archivedStudent = "eva") {
  const calls: URL[] = [];
  useAuthStore.getState().setSessionUser(manager);
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname;
    calls.push(url);
    if (path.endsWith("/context")) return Response.json({ ...context, ...patch });
    if (path.includes("/retired-"))
      return Response.json([
        {
          id: "history",
          student_id: archivedStudent,
          effective_on: interval.start,
          retired_at: "2026-10-01T10:00:00Z",
          ...(path.endsWith("class-enrollments") ? { class_id: "a" } : { group_id: "b" }),
        },
      ]);
    if (path.endsWith("/candidates"))
      return Response.json([
        {
          student_id: "eva",
          display_name: "Eva Malá",
          class_name: "1.A",
          username: "eva.m",
          is_member: false,
        },
        ...(url.searchParams.get("exclude_members") === "true"
          ? []
          : [
              {
                student_id: "adam",
                display_name: "Adam Malý",
                username: "adam.m",
                class_name: "1.B",
                is_member: true,
              },
            ]),
      ]);
    return Response.json([]);
  });
  mountWorkspace(
    <RecordScopeProvider value={{ defaults: { school_year_id: "year" }, interval }}>
      {group ? (
        <CandidateRoster group={group} />
      ) : (
        <StudentDetailsButton
          student="eva"
          name="Eva Malá"
          accountId={null}
          onDate={interval.end}
        />
      )}
    </RecordScopeProvider>,
  );
  if (!group) fireEvent.click(screen.getByRole("button", { name: "Detail žáka: Eva Malá" }));
  return calls;
}

it("bounds the student day to the year and loads each archive separately", async () => {
  const calls = setup();
  await screen.findByText("Angličtina, Sbor");
  expect(screen.getByText("1.A")).toBeVisible();
  expect(screen.getByRole("link", { name: "jana@example.test" })).toHaveAttribute(
    "href",
    "mailto:jana@example.test",
  );
  expect(screen.getByRole("link", { name: "123456789" })).toHaveAttribute("href", "tel:123456789");
  const url = mustExist(calls.find((row) => row.pathname.endsWith("/context")));
  expect(url.pathname).toMatch(/students\/eva\/context$/);
  expect(url.searchParams.get("on_date")).toBe(context.on_date);
  expect(url.searchParams.get("school_year_id")).toBe("year");
  for (const [label, path] of [
    ["Změny tříd", "class-enrollments"],
    ["Změny skupin", "group-memberships"],
  ] as const) {
    fireEvent.click(screen.getByText(label));
    await screen.findByText("Archivováno");
    expect(calls.some((row) => row.pathname.endsWith("/students/eva/retired-" + path))).toBe(true);
  }
});

it.each([
  { id: "adam" },
  { school_year_id: "old" },
  { on_date: interval.end },
])("hides personal contacts when the reply does not match %j", async (patch) => {
  setup(patch);
  await screen.findByText("Údaj není dostupný");
  expect(screen.queryByText("jana@example.test")).toBeNull();
});

it("does not keep contacts open after a session change", async () => {
  setup();
  await screen.findByText("jana@example.test");
  act(() => useAuthStore.getState().setSessionUser({ ...manager, id: "other" }));
  expect(screen.queryByText("jana@example.test")).toBeNull();
});

it("rejects foreign archive rows", async () => {
  setup({}, undefined, "adam");
  await screen.findByText("jana@example.test");
  fireEvent.click(screen.getByText("Změny tříd"));
  await screen.findByText("Údaj není dostupný");
  expect(screen.queryByText("Archivováno")).toBeNull();
});

it("scopes candidate filtering to the current group, day and membership", async () => {
  const calls = setup({}, { id: "choir" });
  await screen.findByText("adam.m");
  fireEvent.click(screen.getByText("Dosud nezařazení"));
  await waitFor(() => expect(screen.queryByText("adam.m")).toBeNull());
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Eva" } });
  await waitFor(() => expect(calls.at(-1)?.searchParams.get("q")).toBe("Eva"));
  const url = mustExist(calls.at(-1));
  expect(url.pathname).toMatch(/teaching-groups\/choir\/candidates$/);
  expect(url.searchParams.get("exclude_members")).toBe("true");
  expect(url.searchParams.get("offset")).toBe("0");
  expect(await screen.findByText("eva.m")).toBeVisible();
});

it("does not request candidates without the assigned division", async () => {
  const calls = setup({}, { id: "choir", division_id: "missing" });
  await screen.findByText("Podklady dělení nejsou dostupné");
  expect(calls.some((url) => url.pathname.endsWith("/candidates"))).toBe(false);
});
