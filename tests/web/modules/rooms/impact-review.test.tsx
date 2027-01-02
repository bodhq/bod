import { RoomImpactReview } from "@modules/rooms/availability/components/RoomImpactReview";
import { useRoomImpactReview } from "@modules/rooms/availability/hooks/useRoomImpactReview";
import { EquipmentRequirements } from "@modules/rooms/equipment/components/EquipmentRequirements";
import "@modules/rooms/i18n";
import { act, cleanup, fireEvent, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

const changes = { capacity: 20 };
const period = { starts_at: "2030-01-03T08:30:12Z", ends_at: "2030-01-04T20:01:07Z" };
const preview = { ...period, preview_revision: "checked" };
const query = vi.fn();
const refetch = vi.fn();
vi.mock("@modules/rooms/availability/api", () => ({
  useRoomImpact: (...args: unknown[]) => {
    query(...args);
    return {
      isSuccess: true,
      fetchStatus: "idle",
      refetch,
      data: { ...preview, sources_checked: ["timetable", "reservations"], impacts: [] },
    };
  },
}));
vi.mock("@modules/rooms/equipment/api", () => ({
  useEquipmentTypes: () => ({
    data: [
      { name: "Kamera", code: "cam", is_active: true },
      { name: "Projektor", code: "old", is_active: false },
    ],
  }),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("expands an incomplete preview with server precision and clears it on a manual edit", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01T10:00Z"));
  const clear = vi.fn();
  const problem = Object.assign(new Error(), { reason: "room_impact_incomplete", context: period });
  const { result } = renderHook(() => useRoomImpactReview("room", changes, problem, clear));
  expect(result.current.preview).toBeNull();
  act(() => result.current.refresh());
  expect(query).toHaveBeenLastCalledWith("room", { changes, ...period });
  expect(clear).toHaveBeenCalledOnce();
  act(() => result.current.refresh());
  expect(refetch).toHaveBeenCalledOnce();
  act(() => result.current.changeRange({ from: "2030-01-01T14:00", to: "2030-01-01T12:00" }));
  expect(result.current.valid).toBe(false);
  expect(query).toHaveBeenLastCalledWith("room", null);
});
it("blocks a stale room revision and confirms only the refreshed range", () => {
  const onConfirm = vi.fn(),
    clearError = vi.fn();
  const props = {
    roomId: "room",
    changes,
    pending: false,
    onBack: vi.fn(),
    onClose: vi.fn(),
    onConfirm,
    clearError,
  };
  const error = Object.assign(new Error(), { reason: "room_impact_stale" });
  const view = render(<RoomImpactReview {...props} error={error} />);
  const save = () => screen.getByRole("button", { name: "Uložit změnu učebny" });
  expect(save()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Obnovit náhled" }));
  expect(refetch).toHaveBeenCalledOnce();
  view.rerender(<RoomImpactReview {...props} error={null} />);
  fireEvent.click(save());
  expect(onConfirm).toHaveBeenCalledWith(preview);
});
it("retains retired equipment until explicitly removed, allowing quantity edits for active types", async () => {
  const onChange = vi.fn();
  const view = render(
    <EquipmentRequirements value={{ old: 3 }} label="Vybavení" onChange={onChange} />,
  );
  expect(screen.getByRole("alert")).toBeVisible();
  await chooseOption(screen.getByRole("combobox", { name: "Vybavení" }), "Kamera");
  expect(onChange).toHaveBeenCalledWith({ old: 3, cam: 1 });
  view.rerender(
    <EquipmentRequirements value={{ old: 3, cam: 1 }} label="Vybavení" onChange={onChange} />,
  );
  fireEvent.change(screen.getByRole("spinbutton", { name: /Kamera/ }), { target: { value: "5" } });
  expect(onChange).toHaveBeenLastCalledWith({ old: 3, cam: 5 });
  fireEvent.click(screen.getByRole("button", { name: /Projektor/ }));
  expect(onChange).toHaveBeenLastCalledWith({ cam: 1 });
  view.rerender(<EquipmentRequirements value={{ cam: 2 }} label="Vybavení" />);
  expect(screen.getByText(/Kamera/)).toBeVisible();
});
