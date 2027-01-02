import { apiClient } from "@core/api/client";
import "@modules/rooms/i18n";
import { RoomEditor } from "@modules/rooms/inventory/components/RoomEditor";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { getResource } from "../../fixtures/catalog";
import { mountWorkspace } from "../../fixtures/workspace";

// Simulate changed API limits without touching generated files or the server.
vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const api = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  const { code, name } = api.zRoomsCreate.shape;
  return {
    ...api,
    zRoomsCreate: api.zRoomsCreate.extend({
      code: code.max(7),
      name: name.unwrap().unwrap().max(42).nullish(),
    }),
  };
});

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
});

it("uses the changed API limits in the room editor, catalog and create parser", () => {
  const resource = getResource("rooms");
  mountWorkspace(<RoomEditor types={[]} onClose={vi.fn()} onSave={vi.fn()} />);
  expect(screen.getByRole("textbox", { name: /Zkratka/ })).toHaveAttribute("maxlength", "7");
  expect(screen.getByRole("textbox", { name: /Název/ })).toHaveAttribute("maxlength", "42");
  expect(resource.fields.find((field) => field.name === "code")?.maxLength).toBe(7);
  expect(resource.fields.find((field) => field.name === "name")?.maxLength).toBe(42);
  const room = { code: "D".repeat(7), name: "A".repeat(42), room_type_code: "lab", capacity: 18 };
  expect(resource.parseCreate(room)).toMatchObject(room);
  expect(() => resource.parseCreate({ ...room, code: room.code + "1" })).toThrow();
  expect(() => resource.parseCreate({ ...room, name: room.name + "1" })).toThrow();
});
