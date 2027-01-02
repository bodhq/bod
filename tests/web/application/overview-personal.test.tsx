import type { OverviewModel } from "@application/overview/hooks/useOverview";
import type { User } from "@core/auth/api";

import { OverviewApiProvider } from "@application/overview/api";
import { PersonalDay } from "@application/overview/components/PersonalDay";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import * as classbook from "@modules/classbook/public";
import * as school from "@modules/school/public";
import * as timetable from "@modules/timetable/public";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../fixtures/workspace";
import { record } from "../modules/classbook/attendance-fixture";
import { chooseOption } from "../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function setup({
  parent = false,
  missing = false,
  request = true,
  mixed = false,
  schedule = false,
} = {}) {
  useAuthStore.setState({
    user: {
      id: "account",
      person_id: parent ? "parent" : "anna",
      active_role: parent ? "parent" : "student",
      permissions: [
        "profile.self.read",
        "classbook.read",
        "timetable.read",
        ...(request ? ["attendance.request"] : []),
      ],
    } as User,
  });
  const urls: URL[] = [];
  const rows = [record("math"), record("art", { subject_name: "Kresba", student_id: "adam" })];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    urls.push(url);
    const path = url.pathname;
    if (path.endsWith("/my-children")) return Response.json([{ student_id: "anna", name: "Anna" }]);
    if (path.endsWith("/my-attendance")) return Response.json(mixed ? rows : rows.slice(0, 1));
    if (path.endsWith("/my-lessons"))
      return Response.json(
        rows.map((row) => ({
          ...row,
          id: row.classbook_entry_id,
          subject_id: row.id,
          status: "signed",
        })),
      );
    if (path.endsWith("/my-excuse-requests"))
      return Response.json([
        { id: "a", status: "open", student_id: "anna" },
        { id: "b", status: "open", student_id: "adam" },
        { id: "c", status: "closed", student_id: "anna" },
      ]);
    if (path.endsWith("/excuse-requests/a"))
      return Response.json({ id: "a", status: "open", items: [] });
    return Response.json([]);
  });
  const display = { parent, attendance: true, day: schedule } as OverviewModel;
  mountWorkspace(
    <OverviewApiProvider value={{ classbook, school: missing ? null : school, timetable }}>
      <PersonalDay display={display} side={<p>Vedlejší obsah</p>} />
    </OverviewApiProvider>,
  );
  return urls;
}

it("uses the pupil identity for absences and counts only their open requests", async () => {
  const urls = setup({ schedule: true });
  await screen.findByText("Podané žádosti k posouzení: 1");
  const link = await screen.findByText("Omluvit hodiny (1)");
  expect(link.closest("a")?.getAttribute("href")).toContain("student=anna");
  expect(
    urls.find((u) => u.pathname.endsWith("/my-attendance"))?.searchParams.get("student_id"),
  ).toBe("anna");
  expect(urls.some((u) => u.pathname.endsWith("/excuse-requests/b"))).toBe(false);
  await chooseOption(screen.getByRole("combobox", { name: /Předmět/ }), "Matematika");
  await chooseOption(screen.getByRole("combobox", { name: /Hodina/ }), /Matematika/);
  expect(screen.getByText("Zameškáno 45 min")).toBeVisible();
});

it("never loads a parent's own attendance when the child provider is missing", () => {
  const urls = setup({ parent: true, missing: true });
  expect(screen.getByText("Vedlejší obsah")).toBeVisible();
  expect(urls).toEqual([]);
});

it("shows a verified child without fetching excuses for a read-only parent", async () => {
  const urls = setup({ parent: true, request: false });
  await screen.findByText("Anna");
  await screen.findByRole("combobox", { name: /Předmět/ });
  expect(urls.some((url) => url.pathname.includes("excuse"))).toBe(false);
  expect(screen.queryByText(/Omluvit hodiny/)).toBeNull();
});

it("excludes another pupil's absences even when the response mixes students", async () => {
  setup({ mixed: true });
  await screen.findByRole("combobox", { name: /Předmět/ });
  expect(screen.getByText("Omluvit hodiny (1)")).toBeVisible();
});
