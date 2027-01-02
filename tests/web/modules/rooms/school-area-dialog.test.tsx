import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import {
  SchoolAreaDialog,
  type SchoolAreaTarget,
} from "@modules/rooms/floor-plans/components/SchoolAreaDialog";
import { emptySchoolPlan, type SchoolPlan } from "@modules/rooms/floor-plans/school-plan";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

afterEach(cleanup);

function open(target: SchoolAreaTarget) {
  const plan: SchoolPlan = {
    ...emptySchoolPlan(),
    betweenBuildings: "5",
    buildings: ["A", "B"].map((id) => ({
      id,
      code: id,
      name: "Budova " + id,
      x: 1,
      y: 2,
      betweenFloors: "2",
      floors: [{ id: id + "0", number: 0, name: "Přízemí", cost: "1", roomIds: [id + "01"] }],
    })),
    links: [{ from: "A", to: "B", cost: "3" }],
  };
  const save = vi.fn<(next: SchoolPlan) => void>();
  const close = vi.fn();
  render(
    <ConfirmProvider>
      <SchoolAreaDialog target={target} plan={plan} onClose={close} onSave={save} />
    </ConfirmProvider>,
  );
  const apply = screen.getByRole("button", { name: "Použít v plánu" });
  const submit = () => {
    fireEvent.click(apply);
    expect(save).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    return mustExist(save.mock.calls[0])[0];
  };
  return { apply, submit, plan };
}

it("blocks duplicate building codes before creating a building with its own ground floor", () => {
  const { apply, submit, plan } = open({ kind: "building" });
  fireEvent.change(screen.getByRole("textbox", { name: /Název budovy/ }), {
    target: { value: "  Hala  " },
  });
  const code = screen.getByRole("textbox", { name: /Kód budovy/ });
  fireEvent.change(code, { target: { value: " A " } });
  expect(apply).toBeDisabled();
  fireEvent.change(code, { target: { value: "H" } });
  expect(submit().buildings[2]).toMatchObject({
    name: "Hala",
    code: "H",
    floors: [{ number: 0, roomIds: [] }],
  });
  expect(plan.buildings).toHaveLength(2);
});

it("checks floor numbers within the building and allows basements", () => {
  const { apply, submit } = open({ kind: "floor", buildingId: "B" });
  fireEvent.change(screen.getByRole("textbox", { name: /Název patra/ }), {
    target: { value: "Suterén" },
  });
  const number = screen.getByRole("spinbutton", { name: /Číslo patra/ });
  for (const value of ["0", "1.5", ""]) {
    fireEvent.change(number, { target: { value } });
    expect(apply).toBeDisabled();
  }
  fireEvent.change(number, { target: { value: "-1" } });
  expect(submit().buildings[1]?.floors[1]).toMatchObject({ name: "Suterén", number: -1 });
});

it.each([
  { kind: "building", id: "A" },
  { kind: "floor", id: "A0", buildingId: "A" },
  { kind: "link", from: "B", to: "A" },
  { kind: "betweenBuildings" },
] as const)("edits $kind without losing placements or duplicating reverse links", (target) => {
  const { submit, apply, plan } = open(target);
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "7.5" } });
  const next = submit();
  const floor = mustExist(mustExist(next.buildings[0]).floors[0]);
  expect(floor.roomIds).toEqual(["A01"]);
  expect(next.buildings[1]).toEqual(plan.buildings[1]);
  if (target.kind === "floor") expect(Number(floor.cost)).toBe(7.5);
  if (target.kind === "building") expect(Number(next.buildings[0]?.betweenFloors)).toBe(7.5);
  if (target.kind === "betweenBuildings") expect(Number(next.betweenBuildings)).toBe(7.5);
  if (target.kind === "link") {
    expect(next.links).toHaveLength(1);
    expect(Number(next.links[0]?.cost)).toBe(7.5);
  }
});
