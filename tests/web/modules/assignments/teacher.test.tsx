import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { LiveHost } from "@modules/assignments/activities/live/components/LiveHost";
import { LiveWorkspace } from "@modules/assignments/activities/live/views/LiveWorkspace";
import "@modules/assignments/i18n";
import { WorkGroups } from "@modules/assignments/workflow/components/WorkGroups";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { activityResult } from "../../fixtures/activities";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  apiClient.setConfig({ baseUrl: base });
  useAuthStore.setState({ user: null });
});

function mount(ui: ReactNode, data: Record<string, unknown>, permissions = ["assignments.write"]) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({ id: "viewer", permissions } as User);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname.replace("/api/v1/", "");
    if (req.method === "GET") return Response.json(data[path] ?? activityResult(url) ?? []);
    const body = await req.json();
    writes.push({ path, body });
    return Response.json({ id: "new", ...body });
  });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>{ui}</ConfirmProvider>
    </QueryClientProvider>,
  );
  return { client, writes };
}

it("validates activity codes before joining and ignores surrounding spaces", () => {
  mount(<LiveWorkspace />, {}, ["activities.respond"]);
  const input = screen.getByRole("textbox", { name: /Kód aktivity/ });
  const join = button("Připojit se");
  expect(input).toHaveAttribute("maxlength", "16");
  for (const value of ["1234567", "1234567!", "12345678901234567"]) {
    fireEvent.change(input, { target: { value } });
    expect(join).toBeDisabled();
  }
  for (const value of [" aB_09-z1 ", "1234567890123456"]) {
    fireEvent.change(input, { target: { value } });
    expect(join).toBeEnabled();
  }
});

const add = "Připravit pracovní skupinu";

function groups(count: number, canCreate = true) {
  const students = Array.from({ length: count }, (_, n) => ({
    student_id: String(n),
    student_name: "Žák " + n,
    state: n ? "missing" : "reviewed",
    submission_id: n ? null : "submission",
  }));
  return mount(<WorkGroups id="task" canCreate={canCreate} />, {
    "assignments/task/progress": { students, matched_count: count, expected_count: count },
    "assignments/task/work-groups": [{ id: "a", name: "První", student_ids: ["0", "1"] }],
  });
}

const button = (name: string) => screen.getByRole("button", { name });

async function draw(count = 5) {
  const view = groups(count);
  fireEvent.click(await screen.findByRole("button", { name: add }));
  fireEvent.change(screen.getByRole("textbox", { name: /Název/ }), {
    target: { value: "  Druhá  " },
  });
  return view;
}

it("draws only unassigned students and submits their unique ids", async () => {
  const { writes } = await draw();
  const size = screen.getByRole("spinbutton");
  expect(size).toHaveValue(3);
  for (const value of ["1", "2.5", "4", "2"]) {
    fireEvent.change(size, { target: { value } });
    if (value !== "2") expect(button("Doplnit losem")).toBeDisabled();
  }
  fireEvent.click(button("Doplnit losem"));
  expect(screen.getByText(/Jeden žák zůstává/)).toBeVisible();
  fireEvent.change(size, { target: { value: "3" } });
  fireEvent.click(button("Doplnit losem"));
  expect(button("Doplnit losem")).toBeDisabled();
  fireEvent.click(button("Uložit"));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: "assignments/task/work-groups",
    body: { name: "Druhá" },
  });
  expect((mustExist(writes[0]).body.student_ids as string[]).slice().sort()).toEqual([
    "2",
    "3",
    "4",
  ]);
});

it("caps the draw at the group limit even when more students are available", async () => {
  await draw(35);
  expect(screen.getByRole("textbox", { name: /Název/ })).toHaveAttribute("maxlength", "200");
  const size = screen.getByRole("spinbutton");
  fireEvent.change(size, { target: { value: "31" } });
  expect(screen.getByText("Pro losování zadejte 2 až 30.")).toBeVisible();
  expect(button("Doplnit losem")).toBeDisabled();
  fireEvent.change(size, { target: { value: "30" } });
  expect(button("Doplnit losem")).toBeEnabled();
});

it("blocks a stale draw if another group claimed a selected student", async () => {
  const { client, writes } = await draw();
  fireEvent.click(button("Doplnit losem"));
  client.setQueryData(
    ["assignments", "work-groups", "task"],
    [{ id: "a", name: "První", student_ids: ["0", "1", "2"] }],
  );
  await screen.findByText(/Někdo z výběru/);
  expect(button("Uložit")).toBeDisabled();
  expect(writes).toEqual([]);
});

it.each([
  true,
  false,
])("prevents creating singleton groups with create permission %s", async (allowed) => {
  groups(3, allowed);
  await screen.findByText("Ve skupinách 2 z 3");
  if (allowed) expect(button(add)).toBeDisabled();
  else expect(screen.queryByText(add)).toBeNull();
});

const live = "activities/live/round/";

function host(status: string, actions: string[]) {
  const lobby = status === "started" || status === "lobby";
  const question_index = lobby ? -1 : 0;
  const shared = {
    status,
    question_index,
    response_count: 0,
    participant_count: 2,
    question_closes_at: null,
  };
  return mount(<LiveHost id="round" onClose={vi.fn()} />, {
    [live + "host"]: {
      ...shared,
      title: "Slovní druhy",
      question_count: 2,
      can_open_next: actions.includes("open"),
      session: { ...shared, id: "round", revision: "r2", title: "Slovní druhy" },
      allowed_actions: actions,
    },
    [live + "projection"]: { ...shared, id: "round", leaderboard: null, question: null },
  });
}

it("permits inspecting participation after completion without changing the session", async () => {
  const { writes } = host("completed", []);
  fireEvent.click(await screen.findByRole("button", { name: "Připojení žáci" }));
  await screen.findByText("Eva Malá");
  expect(screen.queryByText("Ukončit aktivitu")).toBeNull();
  fireEvent.click(button("Skrýt připojené žáky"));
  expect(screen.queryByText("Eva Malá")).toBeNull();
  expect(writes).toEqual([]);
});

it("validates the timer, cancels countdown and opens only on explicit fast-forward", async () => {
  const { writes } = host("started", ["open", "finish"]);
  const duration = await screen.findByRole("spinbutton");
  const open = "Otevřít první otázku";
  for (const value of ["4", "5.5", "3601"]) {
    fireEvent.change(duration, { target: { value } });
    expect(button(open)).toBeDisabled();
    expect(button("Spustit automaticky")).toBeDisabled();
  }
  fireEvent.click(button("60 s"));
  fireEvent.click(button("Spustit automaticky"));
  fireEvent.click(button("Zrušit odpočet"));
  expect(writes).toEqual([]);
  fireEvent.click(button(open));
  fireEvent.click(button("Otevřít hned"));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: live + "control",
    body: {
      action: "open",
      expected_revision: "r2",
      duration_seconds: 60,
    },
  });
});

it.each([
  ["lobby", "start", "Zahájit aktivitu"],
  ["open", "close", "Uzavřít odpovídání"],
  ["closed", "reveal", "Odhalit výsledek"],
  ["revealed", "finish", "Ukončit aktivitu"],
])("controls %s using the displayed revision", async (status, action, label) => {
  const { writes } = host(status, [action]);
  fireEvent.click(await screen.findByRole("button", { name: label }));
  if (action === "finish") {
    expect(writes).toEqual([]);
    const buttons = await screen.findAllByRole("button", { name: label });
    fireEvent.click(mustExist(buttons.at(-1)));
  }
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: live + "control",
    body: { action, expected_revision: "r2" },
  });
  expect(mustExist(writes[0]).body).not.toHaveProperty("duration_seconds");
});
