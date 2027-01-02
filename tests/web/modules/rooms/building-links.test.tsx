import { BuildingLinks } from "@modules/rooms/floor-plans/components/BuildingLinks";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

afterEach(cleanup);

it("uses the same connection in both directions and preserves unrelated routes on reset", async () => {
  const ab = { from: "a", to: "b", cost: "3" },
    bc = { from: "b", to: "c", cost: "8" };
  const plan = {
    buildings: [
      { id: "a", name: "Škola" },
      { id: "b", name: "Hala" },
      { id: "c", name: "Jídelna" },
    ],
    links: [ab, bc],
    betweenBuildings: "5",
  };
  const props = { plan, disabled: false, onChange: vi.fn(), onEdit: vi.fn() };
  const view = render(<BuildingLinks {...props} />);
  expect(screen.getAllByText("Použít výchozí hodnotu")).toHaveLength(1);
  fireEvent.click(screen.getAllByText("Upravit spojení")[1]);
  expect(props.onEdit).toHaveBeenCalledWith({ kind: "link", from: "a", to: "c" });
  await chooseOption(screen.getByRole("combobox"), "Hala");
  expect(screen.getAllByText("Použít výchozí hodnotu")).toHaveLength(2);
  fireEvent.click(screen.getAllByText("Použít výchozí hodnotu")[0]);
  expect(props.onChange).toHaveBeenCalledWith({ ...plan, links: [bc] });
  view.rerender(<BuildingLinks {...props} disabled />);
  for (const button of screen.getAllByRole("button", { name: "Upravit spojení" }))
    expect(button).toBeDisabled();
});
