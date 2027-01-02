import { EquipmentRequirements } from "@modules/rooms/equipment/components/EquipmentRequirements";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

vi.mock("@modules/rooms/equipment/api", () => ({
  useEquipmentTypes: () => ({
    data: [
      { code: "pc", name: "Počítač", is_active: true },
      { code: "old", name: "Video", is_active: false },
      { code: "tv", name: "Televize", is_active: true },
    ],
  }),
}));
afterEach(cleanup);

it("preserves obsolete equipment until explicitly removed and adds active items with minimum one", async () => {
  const onChange = vi.fn();
  const value = { old: 1, pc: 4 };
  const view = render(<EquipmentRequirements value={value} label="Vybavení" onChange={onChange} />);
  expect(screen.getByRole("alert")).toBeVisible();
  await chooseOption(screen.getByRole("combobox"), "Televize");
  expect(onChange).toHaveBeenLastCalledWith({ ...value, tv: 1 });
  fireEvent.change(screen.getByRole("spinbutton", { name: /Počítač/ }), { target: { value: "8" } });
  expect(onChange).toHaveBeenLastCalledWith({ old: 1, pc: 8 });
  fireEvent.click(screen.getByRole("button", { name: "Odebrat Video" }));
  expect(onChange).toHaveBeenLastCalledWith({ pc: 4 });
  view.rerender(<EquipmentRequirements label="Vybavení" value={{ pc: 4, legacy: 2 }} />);
  expect(screen.getByText("Počítač (min. 4), legacy (min. 2)")).toBeVisible();
  view.rerender(<EquipmentRequirements label="Vybavení" value={{}} />);
  expect(view.container).toBeEmptyDOMElement();
});
