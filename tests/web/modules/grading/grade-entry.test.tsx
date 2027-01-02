import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { GradeEntry } from "@modules/grading/gradebook/components/GradeEntry";
import { GradeForm } from "@modules/grading/gradebook/components/GradeForms";
import { TeacherBook } from "@modules/grading/gradebook/views/TeacherBook";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { grade } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

async function form(date = "2026-10-12", student = "p") {
  const close = vi.fn();
  const calls: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "teacher", active_role: "teacher", permissions: ["grading.write"] } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/my-teaching-choices") && url.searchParams.get("on_date") === date)
      return Response.json([
        {
          group_id: "g",
          subject_id: "s",
          group_name: "2.A",
          subject_name: "Čeština",
          students: [{ id: "p", name: "Jan Malý" }],
        },
      ]);
    if (req.method === "GET") return Response.json([]);
    calls.push(req.clone());
    return Response.json(grade);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <GradeForm
            initialGroup="g"
            initialSubject="s"
            initialStudent={student}
            initialDate={date}
            initialPeriod={{ from: "2026-10-01", to: "2026-10-31" }}
            onClose={close}
          />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("combobox", { name: /Žák/ });
  const button = screen.getByRole("button", { name: "Uložit koncept" });
  expect(button).toBeDisabled();
  async function submit() {
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(calls).toHaveLength(1);
    expect(mustExist(calls[0]).url).toMatch(/grading\/grades$/);
    return mustExist(calls[0]).json();
  }
  return { button, calls, submit };
}

it.each([
  "2026-10-01",
  "2026-10-31",
])("accepts boundary %s and submits an exclusive end date", async (date) => {
  const { submit } = await form(date);
  fireEvent.click(screen.getByRole("radio", { name: "2" }));
  expect(await submit()).toMatchObject({
    student_id: "p",
    subject_id: "s",
    group_id: "g",
    graded_on: date,
    value: "2",
    scale_values: grade.scale_values,
    period_to: "2026-11-01",
    comment: null,
  });
});

it.each(["2026-09-30", "2026-11-01"])("blocks out-of-period entry on %s", async (date) => {
  const { button, calls } = await form(date);
  fireEvent.click(screen.getByRole("radio", { name: "2" }));
  expect(screen.getByText(/Datum hodnocení musí být/)).toBeVisible();
  expect(button).toBeDisabled();
  expect(calls).toEqual([]);
});

it("requires a fresh selection when the preselected pupil has left the group", async () => {
  const { button, submit } = await form(undefined, "old");
  expect(await screen.findByText(/Žák není k vybranému datu/)).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  expect(button).toBeDisabled();
  await chooseOption(screen.getByRole("combobox", { name: /Žák/ }), "Jan Malý");
  expect(await submit()).toMatchObject({ student_id: "p" });
});

it("clears the previous mark when defining a non-numeric scale", async () => {
  const { submit, button } = await form();
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  fireEvent.click(screen.getByText("Použít jinou škálu hodnocení"));
  fireEvent.change(screen.getByRole("textbox", { name: /Škála hodnocení/ }), {
    target: { value: "A\nB\nC" },
  });
  expect(button).toBeDisabled();
  await chooseOption(screen.getByRole("combobox", { name: /Hodnota/ }), "B");
  fireEvent.change(screen.getByRole("textbox", { name: /Slovní hodnocení/ }), {
    target: { value: "Skvělé" },
  });
  expect(await submit()).toMatchObject({
    scale: ["A", "B", "C"],
    value: "B",
    scale_values: {},
    comment: "Skvělé",
  });
});

it.each([
  true,
  false,
])("saves by keyboard and advances only with another pupil (%s)", async (advance) => {
  const prior = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scroll,
  });
  try {
    const saved = vi.fn();
    const writes: unknown[] = [];
    const period = { from: "2026-10-01", to: "2026-10-31" };
    apiClient.setConfig({ baseUrl: "http://api:8000" });
    vi.stubGlobal("fetch", async (req: Request) => {
      if (req.method !== "POST") return Response.json([]);
      writes.push(await req.json());
      return Response.json(grade);
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConfirmProvider>
          <GradeEntry
            group="g"
            subject="s"
            student="p"
            name="Jan"
            date="2026-10-12"
            initialWeight="1"
            initialPeriod={period}
            onClose={vi.fn()}
            onSaved={saved}
            nextStudent={advance ? "Eva" : undefined}
          />
        </ConfirmProvider>
      </QueryClientProvider>,
    );
    expect(scroll).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    const first = mustExist(screen.getAllByRole("radio")[0]);
    fireEvent.keyDown(first, { key: "Enter" });
    fireEvent.keyDown(first, { key: "1", ctrlKey: true });
    expect(screen.getByText("Uložit koncept").closest("button")).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /Slovní hodnocení/ }), {
      target: { value: "  Pokrok  " },
    });
    fireEvent.keyDown(first, { key: "2" });
    const mark = mustExist(
      screen.getAllByRole("radio").find((radio) => radio.getAttribute("value") === "2"),
    );
    expect(mark).toHaveFocus();
    expect(mark).toBeChecked();
    fireEvent.keyDown(mark, { key: "Enter" });
    await waitFor(() => expect(saved).toHaveBeenCalledWith(advance, "1", period, grade));
    expect(writes).toMatchObject([
      { student_id: "p", value: "2", comment: "Pokrok", period_to: "2026-11-01" },
    ]);
  } finally {
    if (prior) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", prior);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

it("opens the keyboard grade for the focused pupil without writing before confirmation", async () => {
  const prior = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const url = location.href;
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
  try {
    history.replaceState(null, "", "/app/grading?entryDay=2026-10-12");
    apiClient.setConfig({ baseUrl: "http://api:8000" });
    useAuthStore.setState({
      user: { id: "teacher", active_role: "teacher", permissions: ["grading.write"] } as User,
    });
    const writes: Request[] = [];
    vi.stubGlobal("fetch", async (req: Request) => {
      if (req.method !== "GET") writes.push(req);
      if (new URL(req.url).pathname.endsWith("/my-teaching-choices"))
        return Response.json([
          {
            group_id: "g",
            subject_id: "s",
            group_name: "2.A",
            subject_name: "Čeština",
            students: [
              { id: "p", name: "Anna Malá" },
              { id: "q", name: "Petr Nový" },
            ],
          },
        ]);
      return Response.json([]);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>
          <ConfirmProvider>
            <TeacherBook grades={[]} search="" setSearch={vi.fn()} />
          </ConfirmProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>,
    );
    const first = await screen.findByRole("button", { name: /Přidat známku: Anna/ });
    const second = screen.getByRole("button", { name: /Přidat známku: Petr/ });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowUp" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "3" });
    const mark = mustExist(
      screen.getAllByRole("radio").find((radio) => radio.getAttribute("value") === "3"),
    );
    expect(mark).toBeChecked();
    expect(mark.closest("form")).toHaveTextContent("Anna Malá");
    expect(second).toBeDisabled();
    expect(writes).toEqual([]);
  } finally {
    history.replaceState(null, "", url);
    if (prior) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", prior);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});
