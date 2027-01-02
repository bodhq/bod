import type { FrontendModule, ModuleDefinition } from "@bod/core";

import { validDefinition, validPlugin } from "@application/module-contract";
import { expect, it } from "vitest";

import { prepareRemotes } from "../../../apps/web/config/local-runtime";
import { moduleNames } from "../../../apps/web/config/modules";

const load = prepareRemotes();

it.each(moduleNames)("loads all three source entries for %s without a build", async (id) => {
  expect(await load(id, "public")).toBeDefined();
  const { definition } = await load<{ definition: ModuleDefinition }>(id, "definition");
  expect(validDefinition(definition, id)).toBe(true);
  const plugin = await load<{ default: FrontendModule }>(id, "plugin");
  expect(validPlugin(plugin.default, definition)).toBe(true);
});

it("rejects unknown modules without fetching a remote", async () => {
  await expect(load("unknown", "plugin")).rejects.toThrow("Missing local module entry");
});
