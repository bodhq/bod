import { apiClient } from "@core/api/client";
import { ResourceForm } from "@modules/reservations/booking/components/ReservationForms";
import { SeriesChange } from "@modules/reservations/booking/components/SeriesChange";
import "@modules/reservations/i18n";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { booking, series } from "../../fixtures/teaching";
import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const api = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  const create = api.zResourceCreate.shape;
  const update = api.zUpdateResource.shape;
  const change = api.zSeriesChangeInput.shape;
  return {
    ...api,
    zResourceCreate: api.zResourceCreate.extend({
      name: create.name.max(23),
      capacity: create.capacity.unwrap().unwrap().max(7).optional().default(2),
    }),
    zUpdateResource: api.zUpdateResource.extend({
      name: update.name.max(19),
      capacity: update.capacity.max(5),
    }),
    zSeriesChangeInput: api.zSeriesChangeInput.extend({
      quantity: change.quantity.unwrap().unwrap().max(8).nullish(),
      purpose: change.purpose.unwrap().unwrap().max(37).nullish(),
    }),
  };
});

const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: base });
  vi.unstubAllGlobals();
});

const kit = {
  id: "projector",
  name: "Projektor",
  kind: "equipment" as const,
  capacity: 4,
  room_id: null,
  is_active: true,
  revision: "a".repeat(64),
};

it.each([
  { edit: false, limit: 7, length: 23, initial: 2 },
  { edit: true, limit: 5, length: 19, initial: 4 },
])("uses the distinct capacity and name rules for resource editing ($edit)", async ({
  edit,
  limit,
  length,
  initial,
}) => {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    writes.push(req.clone());
    return Response.json(kit);
  });
  mountWorkspace(<ResourceForm resource={edit ? kit : undefined} onClose={vi.fn()} />);
  const name = screen.getByRole("textbox", { name: /Název/ });
  const capacity = screen.getByRole("spinbutton");
  const save = screen.getByRole("button", { name: "Uložit" });
  expect(name).toHaveAttribute("maxlength", String(length));
  expect(capacity).toHaveValue(initial);
  expect(capacity).toHaveAttribute("max", String(limit));
  fireEvent.change(name, { target: { value: "  Tablet  " } });
  fireEvent.change(capacity, { target: { value: String(limit + 1) } });
  expect(save).toBeDisabled();
  fireEvent.change(capacity, { target: { value: String(limit) } });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    capacity: limit,
    name: "Tablet",
    ...(edit ? { expected_revision: kit.revision } : { kind: "equipment", room_id: null }),
  });
});

it("checks the series change limit before requesting a preview", () => {
  mountWorkspace(<SeriesChange series={series} anchor={booking} room={false} close={vi.fn()} />);
  const quantity = screen.getByRole("spinbutton");
  expect(quantity).toHaveAttribute("max", "8");
  expect(screen.getByRole("textbox", { name: /Účel rezervace/ })).toHaveAttribute(
    "maxlength",
    "37",
  );
  fireEvent.change(quantity, { target: { value: "9" } });
  expect(screen.getByRole("button", { name: "Zkontrolovat změny" })).toBeDisabled();
});
