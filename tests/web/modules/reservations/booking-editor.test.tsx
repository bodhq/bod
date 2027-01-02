import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { BookingEditor } from "@modules/reservations/booking/components/BookingEditor";
import { RoomBooking } from "@modules/reservations/booking/components/RoomBooking";
import { SeriesChange } from "@modules/reservations/booking/components/SeriesChange";
import "@modules/reservations/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { booking, series } from "../../fixtures/teaching";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

function open(
  options: {
    edit?: boolean;
    cancelled?: boolean;
    inactive?: boolean;
    equipment?: boolean;
    weekly?: boolean;
    unverified?: boolean;
    occupied?: boolean;
    mismatch?: boolean;
    detail?: Record<string, unknown>;
    preview?: Record<string, unknown>;
    conflict?: boolean;
  } = {},
) {
  const close = vi.fn();
  const writes: Request[] = [];
  const checks: URL[] = [];
  const room = {
    id: booking.resource_id,
    name: "D201",
    is_active: !options.inactive,
    capacity: 4,
    kind: options.equipment ? "equipment" : "room",
  };
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path.endsWith("/resources")) return Response.json([room]);
    if (path.endsWith("/available")) return Response.json(options.mismatch ? [] : [room]);
    if (path.endsWith("/availability")) {
      checks.push(url);
      const occupied = options.occupied || (options.conflict && writes.length > 0);
      const quantity = Number(url.searchParams.get("quantity"));
      return Response.json({
        resource_id: room.id,
        starts_at: url.searchParams.get("starts_at"),
        ends_at: url.searchParams.get("ends_at"),
        available: !occupied,
        verified: !options.unverified,
        requested_quantity: quantity,
        available_quantity: occupied ? 0 : quantity,
        reasons: occupied ? ["reservation_occupancy"] : [],
        ...options.detail,
      });
    }
    if (path.endsWith("/occupancy")) return Response.json({ intervals: [] });
    if (path.endsWith("/series-preview")) {
      const body = await req.json();
      const entries = ["04", "11", "18", "25"].map((day, position) => {
        const local_date = "2099-05-" + day;
        const excluded = body.excluded_dates.includes(local_date);
        return {
          local_date,
          position,
          verified: true,
          reasons: [],
          available_quantity: 1,
          status: excluded ? "excluded" : day === "11" ? "unavailable" : "available",
          starts_at: local_date + "T08:00:00Z",
          ends_at: local_date + "T09:00:00Z",
        };
      });
      return Response.json({
        entries,
        resource_id: room.id,
        blockers: [],
        confirmation_available:
          entries.every((item) => item.status !== "unavailable") && !!body.purpose,
        timezone: body.timezone,
        purpose: body.purpose,
        quantity: body.quantity,
        created_count: entries.length - body.excluded_dates.length,
        excluded_count: body.excluded_dates.length,
        preview_revision: body.purpose + "-" + body.excluded_dates.length,
        ...(body.excluded_dates.length ? options.preview : {}),
      });
    }
    writes.push(req.clone());
    if (options.conflict)
      return Response.json(
        {
          error: { reason: "reservation_capacity_exceeded", message: "Obsazeno" },
        },
        { status: 409 },
      );
    return Response.json(booking);
  });
  const reservation = options.cancelled
    ? { ...booking, status: "cancelled" as const }
    : options.edit
      ? booking
      : undefined;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmProvider>
        <BookingEditor
          initialResource={room.id}
          initialDay="2099-05-04"
          reservation={reservation}
          weekly={options.weekly}
          initialInterval={reservation || options.mismatch ? undefined : booking}
          onClose={close}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  const purpose = screen.getByRole("textbox", { name: /Účel rezervace/ });
  fireEvent.change(purpose, { target: { value: "  Doučování  " } });
  const submit = () =>
    screen.getByRole("button", {
      name: /Rezervovat tento|Uložit změny rezervace|Rezervovat vybrané/,
    });
  async function save() {
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.click(submit());
    await waitFor(() => expect(writes).toHaveLength(1));
    return mustExist(writes[0]).json();
  }
  return { writes, checks, purpose, submit, save };
}

it.each([
  [{ occupied: true }, /Učebna není dostupná/],
  [{ unverified: true }, /Dostupnost není plně ověřena/],
  [{ mismatch: true }, /Seznam a detail uvádějí jinou dostupnost/],
  [{ cancelled: true }, /Učebna je volná/],
] as const)("blocks a reservation for %o even with a non-empty purpose", async (options, message) => {
  const form = open(options);
  expect(await screen.findByText(message)).toBeVisible();
  expect(form.submit()).toBeDisabled();
  expect(form.writes).toHaveLength(0);
});

it.each([
  { equipment: true },
  { inactive: true },
])("rechecks the room from an external deep link %o", async (flags) => {
  const form = open(flags);
  await screen.findByText(/Tuto učebnu už nelze rezervovat/);
  expect(form.submit()).toBeDisabled();
  expect(form.writes).toEqual([]);
});

it("checks occupancy, recalculates the duration and sends the verified time", async () => {
  const form = open();
  await screen.findByText("Učebna je volná");
  fireEvent.click(screen.getByText("Zobrazit obsazenost"));
  await screen.findByText("V tomto intervalu nejsou aktivní rezervace");
  fireEvent.click(screen.getByRole("radio", { name: "90 minut" }));
  const body = await form.save();
  expect(body).toMatchObject({ resource_id: booking.resource_id, purpose: "Doučování" });
  expect(Date.parse(body.ends_at) - Date.parse(body.starts_at)).toBe(90 * 60000);
  expect(form.checks.at(-1)?.searchParams.get("ends_at")).toBe(body.ends_at);
});

it("excludes the edited booking from the check and sends its revision", async () => {
  const form = open({ edit: true });
  const body = await form.save();
  expect(form.checks[0]?.searchParams.get("reservation_id")).toBe(booking.id);
  expect(body).toMatchObject({ expected_revision: booking.revision, purpose: "Doučování" });
  expect(mustExist(form.writes[0]).url).toContain("/reservations/" + booking.id);
});

it("requires a fresh series preview after skipping a conflict and changing purpose", async () => {
  const form = open({ weekly: true });
  const conflict = await screen.findByRole("checkbox", { name: /11\.\s*5\.\s*2099/ });
  expect(form.submit()).toBeDisabled();
  fireEvent.click(conflict);
  await waitFor(() => expect(form.submit()).toBeEnabled());
  fireEvent.change(form.purpose, { target: { value: "Nový účel" } });
  expect(form.submit()).toBeDisabled();
  const body = await form.save();
  expect(body).toMatchObject({
    excluded_dates: ["2099-05-11"],
    repeat_count: 4,
    expected_preview_revision: "Nový účel-1",
    purpose: "Nový účel",
  });
  expect(mustExist(form.writes[0]).url).toMatch(/reservations\/series$/);
});

function changeSeries(blocked = false) {
  const close = vi.fn();
  const previews: Request[] = [];
  const writes: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.url.endsWith("/change-preview")) {
      previews.push(req.clone());
      const input = await req.json();
      return Response.json({
        confirmation_available: !blocked,
        preview_revision: "check-" + previews.length,
        skipped_cancelled_count: 1,
        issues: blocked ? [{ reason: "reservation_series_past_occurrence" }] : [],
        entries: [{ ...input, previous_starts_at: booking.starts_at, reservation_id: booking.id }],
      });
    }
    writes.push(req.clone());
    return Response.json(series);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <SeriesChange series={series} anchor={booking} room={false} close={close} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return {
    previews,
    writes,
    close,
    review: () => fireEvent.click(screen.getByText("Zkontrolovat změny")),
  };
}

it.each([
  true,
  false,
])("invalidates the series preview after changing the scope or purpose (cancel %s)", async (cancel) => {
  const { review, previews, writes, close } = changeSeries();
  const save = screen.getByRole("button", { name: "Potvrdit změny" });
  expect(save).toBeDisabled();
  review();
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(screen.getByRole("radio", { name: "Tento a následující" }));
  expect(save).toBeDisabled();
  if (cancel) fireEvent.click(screen.getByRole("radio", { name: "Zrušit rezervaci" }));
  else
    fireEvent.change(screen.getByRole("textbox", { name: /Účel rezervace/ }), {
      target: { value: "  Laboratoř  " },
    });
  review();
  const confirm = screen.getByRole("button", {
    name: cancel ? "Potvrdit zrušení" : "Potvrdit změny",
  });
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(screen.getByText(/Již zrušené termíny/)).toBeVisible();
  fireEvent.click(confirm);
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/series\/group\/change$/);
  const body = await mustExist(writes[0]).json();
  expect(body).toMatchObject({
    ...(await mustExist(previews[1]).json()),
    scope: "following",
    anchor_reservation_id: booking.id,
    decision: cancel ? "cancel" : "reschedule",
    expected_preview_revision: "check-2",
  });
  if (cancel) expect(body).not.toHaveProperty("starts_at");
  else expect(body.purpose).toBe("Laboratoř");
});

it("blocks changes to a series with a past occurrence", async () => {
  const { review, writes } = changeSeries(true);
  review();
  await screen.findByText(/Řada zahrnuje minulý termín/);
  expect(screen.getByRole("button", { name: "Potvrdit změny" })).toBeDisabled();
  expect(writes).toEqual([]);
});

function directory(allowed: boolean, available: boolean) {
  useAuthStore.setState({
    user: { id: "p", permissions: allowed ? ["reservations.use"] : ["rooms.read"] } as User,
  });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const fetch = vi.fn(async (req: Request) => {
    if (req.url.includes("/availability"))
      return Response.json({
        resource_id: "room",
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        requested_quantity: 1,
        available_quantity: 1,
        verified: true,
        available: true,
        reasons: [],
      });
    return Response.json([
      { id: "room", name: "D201", room_id: "r", kind: "room", is_active: true },
      { id: "hidden", name: "D202", room_id: "s", kind: "room", is_active: false },
      { id: "kit", name: "Projektor", room_id: "r", kind: "equipment", is_active: true },
    ]);
  });
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <RoomBooking
          available={available}
          showUnavailableReason
          interval={booking}
          onSaved={vi.fn()}
        >
          {(action) => (
            <section>
              Učebny{action?.("r")}
              {action?.("s")}
            </section>
          )}
        </RoomBooking>
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return fetch;
}

it.each([
  [false, true],
  [true, false],
])("does not fetch bookable resources without both gates %s %s", (permission, available) => {
  expect(directory(permission, available)).not.toHaveBeenCalled();
  expect(screen.getByText("Učebny")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

it("maps only an active room resource and checks its availability after opening", async () => {
  directory(true, true);
  await screen.findByText("Tato učebna není v nabídce rezervací.");
  fireEvent.click(screen.getByRole("button", { name: "Rezervovat" }));
  expect(await screen.findByText("Učebna je volná")).toBeVisible();
  expect(screen.getByText("Rezervovat D201")).toBeVisible();
});

it("invalidates availability after a concurrent booking while preserving the purpose", async () => {
  const form = open({ conflict: true });
  await form.save();
  await screen.findByText(/Učebna není dostupná/);
  expect(form.checks.length).toBeGreaterThan(1);
  expect(form.submit()).toBeDisabled();
  expect(form.purpose).toHaveValue("  Doučování  ");
  expect(form.writes).toHaveLength(1);
});

it.each([
  { resource_id: "other" },
  { requested_quantity: 3 },
  { available_quantity: 0 },
  { starts_at: "2099-05-04T07:00:00Z" },
  { ends_at: "2099-05-04T11:00:00Z" },
])("rejects availability for a different request %j", async (detail) => {
  const form = open({ detail });
  await screen.findByText(/Před potvrzením zkontrolujte/);
  expect(form.submit()).toBeDisabled();
  expect(form.writes).toHaveLength(0);
});

it.each([
  { resource_id: "other" },
  { entries: [] },
  { excluded_count: 0 },
  { preview_revision: "" },
  { purpose: "Cizí rezervace" },
  { quantity: 3 },
  { blockers: ["reservation_series_empty"] },
])("cannot confirm a mismatched weekly preview %j", async (preview) => {
  const form = open({ weekly: true, preview });
  fireEvent.click(await screen.findByRole("checkbox", { name: /11\.\s*5\.\s*2099/ }));
  await screen.findByText(/Před potvrzením zkontrolujte/);
  expect(form.submit()).toBeDisabled();
  expect(form.writes).toHaveLength(0);
});
