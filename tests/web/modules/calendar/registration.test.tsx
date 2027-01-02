import type { EventRead } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { EventRegistration } from "@modules/calendar/events/components/EventRegistration";
import "@modules/calendar/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const base = apiClient.getConfig().baseUrl;
const event: EventRead = {
  id: "outing",
  title: "Výlet",
  revision: "event-r",
  status: "active",
  starts_at: "2099-06-01T10:00:00Z",
  ends_at: "2099-06-01T12:00:00Z",
  all_day: false,
  location: null,
  description: null,
  organizer_id: "teacher",
  created_at: "2026-09-10T12:00:00Z",
  updated_at: "2026-09-10T12:00:00Z",
  target_group_ids: [],
  timezone: "Europe/Prague",
};
const join = "Přihlásit se na akci";
const leave = "Odhlásit se z akce";
const remove = "Odhlásit účastníka";
const key = ["calendar", "registration", event.id];
const participant = { id: "row", student_id: "p", student_name: "Eva Malá", status: "registered" };
const settings = { capacity: 3, revision: "settings-r" };

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: base });
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});

function setup(editable = false, status: EventRead["status"] = "active", role = "student") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    id: "viewer",
    username: "viewer",
    active_role: role,
    permissions: [],
    created_at: event.created_at,
    updated_at: event.updated_at,
    is_active: true,
    must_change_password: false,
    phone: null,
    display_name: null,
    email: null,
    first_name: null,
    last_name: null,
  });
  const responses: Record<string, unknown> = {
    registration: {
      registration_open: true,
      my_status: null,
      capacity: 3,
      registered_count: 2,
      waiting_count: 0,
    },
    "registration-settings": settings,
    "registration-participants": [participant],
  };
  const writes: unknown[] = [];
  const reads: string[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1/school-calendar/events/outing/", "");
    if (req.method === "GET") {
      reads.push(path);
      const data = responses[path];
      return data instanceof Response ? data.clone() : Response.json(data);
    }
    writes.push({ path, method: req.method, body: await req.json() });
    return Response.json({ id: "row" });
  });
  const start = () =>
    render(
      <QueryClientProvider client={client}>
        <ConfirmProvider>
          <EventRegistration event={{ ...event, status }} editable={editable} onClose={vi.fn()} />
        </ConfirmProvider>
      </QueryClientProvider>,
    );
  return { client, reads, responses, writes, start };
}

it.each([
  ["student", "draft"],
  ["student", "cancelled"],
  ["teacher", "active"],
  ["parent", "active"],
] as const)("does not fetch student registration for %s on %s", (role, status) => {
  const view = setup(false, status, role);
  view.start();
  expect(screen.queryByRole("button")).toBeNull();
  expect(view.reads).toEqual([]);
});

it.each([
  null,
  "waiting",
  "registered",
  "cancelled",
])("uses the correct personal action from %s", async (state) => {
  const view = setup();
  const joined = state === "registered" || state === "waiting";
  Object.assign(view.responses.registration as object, {
    my_status: state,
    my_waiting_position: state === "waiting" ? 2 : null,
  });
  view.start();
  const button = await screen.findByRole("button", { name: joined ? leave : join });
  Object.assign(view.responses.registration as object, {
    my_status: joined ? "cancelled" : "registered",
  });
  fireEvent.click(button);
  await screen.findByRole("button", { name: joined ? join : leave });
  expect(view.writes).toEqual([
    {
      path: joined ? "registration/cancel" : "registration",
      method: "POST",
      body: { command_id: expect.any(String) },
    },
  ]);
});

it.each([
  null,
  "registered",
  "waiting",
])("disables stale registration after refresh fails from %s", async (state) => {
  const view = setup();
  Object.assign(view.responses.registration as object, { my_status: state });
  view.start();
  await screen.findByRole("button", { name: state ? leave : join });
  view.responses.registration = new Response(null, { status: 503 });
  await view.client.invalidateQueries({ queryKey: key });
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: state ? leave : join })).toBeDisabled();
  expect(view.writes).toEqual([]);
});

it.each([
  true,
  false,
])("validates capacity and uses the right revision for existing settings %s", async (existing) => {
  const view = setup(true);
  if (!existing) view.responses["registration-settings"] = new Response(null, { status: 404 });
  view.start();
  fireEvent.click(await screen.findByText(existing ? "Nastavit kapacitu" : "Zapnout přihlašování"));
  const input = screen.getByRole("spinbutton");
  const save = screen.getByRole("button", { name: "Uložit" });
  expect(input).toHaveValue(existing ? 3 : 30);
  for (const value of ["0", "1.5", "10001"]) {
    fireEvent.change(input, { target: { value } });
    expect(save).toBeDisabled();
  }
  fireEvent.change(input, { target: { value: "25" } });
  fireEvent.click(save);
  await waitFor(() => expect(view.writes).toHaveLength(1));
  expect(view.writes).toMatchObject([
    {
      path: "registration-settings",
      method: existing ? "PATCH" : "POST",
      body: { capacity: 25, expected_revision: existing ? "settings-r" : "event-r" },
    },
  ]);
});

it("requires confirmation to cancel the named participant by student id", async () => {
  const view = setup(true);
  view.start();
  fireEvent.click(await screen.findByText(remove));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Eva Malá")).toBeVisible();
  expect(view.writes).toEqual([]);
  fireEvent.click(dialog.getByRole("button", { name: remove }));
  await waitFor(() =>
    expect(view.writes).toMatchObject([
      { path: "registration-participants/p/cancel", method: "POST" },
    ]),
  );
});

it.each([
  null,
  "waiting",
  "registered",
])("keeps closed registration read only from %s", async (state) => {
  const view = setup();
  Object.assign(view.responses.registration as object, {
    registration_open: false,
    my_status: state,
  });
  view.start();
  await screen.findByText(/Přihlašování a odhlašování je uzavřené/);
  const action = screen.getByRole("button", { name: state ? leave : join });
  expect(action).toBeDisabled();
  fireEvent.click(action);
  expect(view.writes).toEqual([]);
});

it("keeps participant history without offering changes on a cancelled event", async () => {
  const view = setup(true, "cancelled");
  view.start();
  await screen.findByText("Eva Malá");
  expect(screen.queryByText(remove)).toBeNull();
  expect(screen.queryByText("Nastavit kapacitu")).toBeNull();
  expect(view.writes).toEqual([]);
});

it("waits for the new registration status before allowing the opposite operation", async () => {
  const view = setup();
  view.start();
  const button = await screen.findByRole("button", { name: join });
  let resolve!: (value: Response) => void;
  vi.stubGlobal(
    "fetch",
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  let refresh!: Promise<void>;
  act(() => {
    refresh = view.client.invalidateQueries({ queryKey: key });
  });
  await waitFor(() => expect(button).toBeDisabled());
  await act(async () => {
    resolve(
      Response.json({
        ...settings,
        registration_open: true,
        my_status: "registered",
        registered_count: 3,
        waiting_count: 0,
      }),
    );
    await refresh;
  });
  expect(await screen.findByRole("button", { name: leave })).toBeEnabled();
});
