import type { FrontendModule } from "@bod/core";

import { collectModuleExtensions, extensionOwner } from "@application/module-extensions";
import { expect, it, vi } from "vitest";

import { extensionOwners } from "../../../apps/web/config/extension-owners";

vi.mock("@application/module-diagnostics", () => ({ warnModule: vi.fn() }));

const entry = (key: string) =>
  `export default { ...definition, extensions: { "${key}": render } } satisfies FrontendModule`;

it("derives providers from local module entries without evaluating the implementation", () => {
  expect(
    extensionOwners([
      ["demo", entry("demo.panel")],
      ["second", "export default {pages: []}"],
      ["quoted", 'export default {"extensions": {"quoted.panel": render}}'],
    ]),
  ).toEqual({ "demo.panel": "demo", "quoted.panel": "quoted" });
  expect(
    extensionOwners([
      ["a", entry("access.audit-titles")],
      ["b", entry("access.audit-titles")],
    ]),
  ).toEqual({});
  expect(() =>
    extensionOwners([
      ["a", entry("demo.panel")],
      ["b", entry("demo.panel")],
    ]),
  ).toThrow(/Duplicate/);
  expect(() => extensionOwners([["a", "export default {extensions: {...extras}}"]])).toThrow(
    /literal/,
  );
  expect(() => extensionOwners([["a", "export default {extensions: {[key]: view}}"]])).toThrow(
    /literal/,
  );
});

function contribution(id: string, key: string, value: unknown) {
  return { id, extensions: { [key]: value } } as FrontendModule;
}

const catalog = { core_version: "test", modules: [] };
it("prevents a remote module from claiming another provider's slot", () => {
  const key = "system.import-profiles";
  const render = () => null;
  const owner = extensionOwner(key);
  expect(owner).toBe("school");
  if (!owner) throw new Error("Missing provider");
  const valid = contribution(owner, key, render);
  const foreign = contribution("unrelated", key, render);
  expect(collectModuleExtensions([valid], catalog)[key]).toBe(render);
  expect(collectModuleExtensions([foreign], catalog)[key]).toBeUndefined();
  expect(collectModuleExtensions([valid, foreign], catalog)[key]).toBeUndefined();
  expect(
    collectModuleExtensions([contribution(owner, "unknown.item", render)], catalog)["unknown.item"],
  ).toBeUndefined();
});

it("accepts correction metadata only from its declared provider and namespace", () => {
  const key = "access.correction-events";
  const corrections = { classbook_entries: ["classbook.corrected"] };
  const resolve = (value: unknown) =>
    collectModuleExtensions([contribution("classbook", key, value)], catalog)[key];
  expect(resolve(corrections)).toEqual(corrections);
  expect(resolve({ classbook_entries: ["other.corrected"] })).toBeUndefined();
  expect(resolve({ classbook_entries: "classbook.corrected" })).toBeUndefined();
  expect(resolve(() => null)).toBeUndefined();
});
