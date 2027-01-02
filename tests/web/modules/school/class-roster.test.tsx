import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ClassRoster } from "@modules/school/classes/components/ClassRoster";
import "@modules/school/i18n";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const classroom = { id: crypto.randomUUID(), name: "2.A", school_year_id: "year" };
const year = { id: "year", name: "2026/27", starts_on: "2026-09-01", ends_on: "2027-09-01" };
const students = ["Anna", "Petr", "Jana"].map((name, i) => ({
  id: crypto.randomUUID(),
  name,
  record_code: "CODE" + i,
}));
const manager = { id: "admin", permissions: ["school.manage"] } as User;

const assign = (count: number) =>
  screen.getByRole("button", { name: "Přidat vybrané žáky (" + count + ")" });

async function start() {
  useAuthStore.getState().setSessionUser(manager);
  const writes: string[] = [];
  const save = vi.fn(async () => true);
  const enrolled = [
    { student_id: mustExist(students[2]).id, valid_from: "2027-01-01", valid_to: year.ends_on },
    { student_id: mustExist(students[1]).id, valid_from: "2025-09-01", valid_to: year.starts_on },
  ];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/school-years")) return Response.json([year]);
    if (path.endsWith("/context")) return Response.json({ students: [] });
    if (path.endsWith("/unassigned-students")) return Response.json(students);
    if (!path.endsWith("/class-enrollments")) return Response.json([]);
    if (req.method === "GET") return Response.json(enrolled);
    const body = await req.json();
    writes.push(body.student_id);
    if (!(await save())) return new Response(null, { status: 409 });
    enrolled.push(body);
    return Response.json(body);
  });
  mount(<ClassRoster classroom={classroom} />);
  const open = await screen.findByRole("button", { name: "Přidat na vlastní období" });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(await dialog.findByRole("checkbox", { name: /Anna/ }));
  fireEvent.click(dialog.getByRole("checkbox", { name: /Petr/ }));
  return { writes, save, enrolled, dialog };
}

it("keeps disjoint enrollments eligible and retries only the unfinished part of a class", async () => {
  const { writes, save, enrolled, dialog } = await start();
  expect(dialog.queryByText("Jana")).toBeNull();
  save.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  fireEvent.click(assign(2));
  await screen.findByText(/Část žáků už je přiřazená/);
  await waitFor(() => expect(assign(1)).toBeEnabled());
  fireEvent.click(assign(1));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes).toEqual([
    mustExist(students[0]).id,
    mustExist(students[1]).id,
    mustExist(students[1]).id,
  ]);
  expect(enrolled.slice(2)).toEqual(
    students.slice(0, 2).map((student) => ({
      class_id: classroom.id,
      student_id: student.id,
      valid_from: year.starts_on,
      valid_to: year.ends_on,
    })),
  );
});

it.each(["revoked", "new login"])("stops a batch before the next write (%s)", async (mode) => {
  const { writes, save } = await start();
  let resolve!: (value: boolean) => void;
  save.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  fireEvent.click(assign(2));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  act(() => {
    const auth = useAuthStore.getState();
    if (mode === "revoked") auth.setUser({ ...manager, permissions: [] });
    else auth.setSessionUser(manager);
  });
  await act(async () => resolve(true));
  expect(writes).toEqual([mustExist(students[0]).id]);
  expect(screen.queryByRole("dialog")).toBeNull();
});
