import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { EquipmentTypes } from "@modules/rooms/equipment/components/EquipmentTypes";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

vi.mock("@modules/rooms/equipment/api", () => ({
  useEquipmentTypes: () => ({
    data: [{ code: "screen", name: "Plátno", is_active: true, revision: 1 }],
  }),
  useEquipmentActions: () => ({}),
}));
afterEach(cleanup);

it.each([
  "Nový druh vybavení",
  "Upravit",
])("po zavření akce %s zachová původní katalog", async (name) => {
  const close = vi.fn();
  render(
    <ConfirmProvider>
      <EquipmentTypes onClose={close} />
    </ConfirmProvider>,
  );
  const catalogue = screen.getByRole("dialog");
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  const editor = await screen.findByRole("dialog", { name: /druh vybavení/i });
  expect(editor).not.toBe(catalogue);
  expect(button).toBeInTheDocument();
  fireEvent.keyDown(editor, { key: "Escape" });
  await waitFor(() => expect(screen.getByRole("dialog")).toBe(catalogue));
  expect(screen.getByRole("button", { name })).toBe(button);
  expect(close).not.toHaveBeenCalled();
});
