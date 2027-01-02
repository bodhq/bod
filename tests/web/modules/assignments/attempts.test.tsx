import type { AttemptRead, StudentActivityRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { StudentActivity } from "@modules/assignments/activities/student/views/StudentActivity";
import "@modules/assignments/i18n";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const quiz: StudentActivityRead = {
  id: "v1",
  activity_id: "quiz",
  number: 1,
  title: "Počítání",
  kind: "quiz",
  delivery_mode: "self",
  due_at: "2099-01-01T12:00:00Z",
  status: "published",
  group_id: "a",
  subject_id: "math",
  max_attempts: 2,
  questions: [
    { id: "one", prompt: "Dva plus dva", options: ["Čtyři", "Pět"] },
    { id: "two", prompt: "Tři plus tři", options: ["Šest", "Sedm"] },
  ],
};
const draft: AttemptRead = {
  id: "attempt",
  student_id: "p",
  version_id: quiz.id,
  created_at: "2026-09-01T10:00:00Z",
  submitted_at: null,
  points: null,
  revision: "r1",
  answers: {},
  number: 1,
  status: "in_progress",
};

function start(rows: AttemptRead[], activity = quiz) {
  useAuthStore.setState({
    user: { id: "p", active_role: "student", permissions: ["activities.respond"] } as User,
  });
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "GET")
      return Response.json(path.endsWith("/versions/v1/attempts") ? rows : []);
    writes.push(req.clone());
    if (path.endsWith("/save"))
      return Response.json({ ...draft, revision: "r2", answers: (await req.json()).answers });
    if (path.endsWith("/submit"))
      return Response.json({
        ...draft,
        status: "submitted",
        revision: "r3",
        points: 2,
        answers: { one: "Čtyři", two: "Šest" },
      });
    return Response.json(draft);
  });
  const view = mountWorkspace(<StudentActivity activity={activity} />);
  return { writes, view };
}

const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

it("saves all answers before reviewing and submits just the saved revision", async () => {
  const { writes } = start([draft]);
  await click("Pokračovat v pokusu");
  expect(screen.getByRole("button", { name: "Uložit odpovědi" })).toBeDisabled();
  await click("Další");
  fireEvent.click(screen.getByText("Šest"));
  await click("První nezodpovězená otázka");
  fireEvent.click(screen.getByText("Čtyři"));
  await click("Uložit a zkontrolovat");
  await screen.findByRole("button", { name: "Odevzdat pokus" });
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/attempts\/attempt\/save$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    answers: { one: "Čtyři", two: "Šest" },
    expected_revision: "r1",
  });
  await click("Odevzdat pokus");
  await screen.findByText("Body: 2 z 2");
  expect(writes).toHaveLength(2);
  expect(mustExist(writes[1]).url).toMatch(/attempts\/attempt\/submit$/);
  expect(await mustExist(writes[1]).json()).toMatchObject({ expected_revision: "r2" });
  expect(screen.queryByRole("radiogroup")).toBeNull();
});

it.each([
  "version",
  "account",
])("starts only after confirmation and resets on %s change", async (change) => {
  const { writes, view } = start([]);
  await click("Začít pokus");
  expect(writes).toHaveLength(0);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Začít pokus" }));
  await screen.findByText("Dva plus dva");
  if (change === "version") view.rerender(<StudentActivity activity={{ ...quiz, id: "v2" }} />);
  else
    act(() =>
      useAuthStore.getState().setSessionUser({
        id: "other",
        active_role: "student",
        permissions: ["activities.respond"],
      } as User),
    );
  await screen.findByText("Využité pokusy: 0 z 2");
  expect(screen.getByRole("button", { name: "Začít pokus" })).toBeEnabled();
  expect(screen.queryByText("Dva plus dva")).toBeNull();
  expect(writes).toHaveLength(1);
});

it("does not resume or start a quiz after the deadline", async () => {
  const { writes } = start([draft], { ...quiz, due_at: "2020-01-01T00:00:00Z" });
  await screen.findByText(/Termín uplynul/);
  expect(screen.queryByRole("button", { name: /Pokračovat v pokusu|Začít pokus/ })).toBeNull();
  expect(writes).toEqual([]);
});
