import { loadModules, ModuleLoadError } from "@application/installed-modules";
import { overviewApis } from "@application/overview/api";
import { afterEach, expect, it, vi } from "vitest";

import { version } from "../../../apps/web/package.json";

const load = vi.hoisted(() => vi.fn());
const prepare = vi.hoisted(() => vi.fn(() => load));
vi.mock("@application/federated-runtime", () => ({ prepareRemotes: prepare }));
vi.mock("@application/module-diagnostics", () => ({ warnModule: vi.fn() }));

function entry(id: string, requires: string[] = []) {
  return { id, version: "2", title: id, requires, entry: `/${id}`, roles: {}, role_contexts: {} };
}

const catalog = {
  core_version: version,
  modules: [
    entry("school"),
    entry("timetable", ["school"]),
    entry("classbook", ["timetable"]),
    entry("other"),
  ],
};

function remote(id: string, stage: string) {
  const definition = {
    id,
    navigation: { href: `/app/new-${id}`, title: id, icon: () => null },
    loading: () => null,
    canAccess: () => true,
    resources: [],
    workflows: [],
  };
  if (stage === "public") return { provider: id };
  if (stage === "definition") return { definition };
  return { default: { ...definition, pages: [{ path: "/", component: () => null }] } };
}

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  load.mockReset();
});

it.each([
  "public",
  "definition",
  "plugin",
])("removes dependent modules after a failed %s import while keeping unrelated routes", async (stage) => {
  load.mockImplementation(async (id: string, key: string) => {
    if (id === "timetable" && key === stage) throw new Error("offline");
    return remote(id, key);
  });
  const loaded = await loadModules(catalog);
  expect(loaded.modules.map((item) => item.id)).toEqual(["school", "other"]);
  expect(loaded.failures).toMatchObject([
    { id: "timetable", stage },
    { id: "classbook", stage: "dependency", dependencyId: "timetable" },
  ]);
  expect(overviewApis(loaded.publicApis)).toEqual({
    school: { provider: "school" },
    timetable: null,
    classbook: null,
  });
  expect(load).not.toHaveBeenCalledWith("classbook", "plugin");
  load.mockImplementation(remote);
  const recovered = await loadModules(catalog);
  expect(recovered.failures).toEqual([]);
  expect(recovered.modules.map((item) => item.navigation.href)).toEqual(
    catalog.modules.map((item) => `/app/new-${item.id}`),
  );
  expect(overviewApis(recovered.publicApis).classbook).toEqual({ provider: "classbook" });
});

it("limits a pending module load and ignores a late resolution", async () => {
  vi.useFakeTimers();
  const slow = Promise.withResolvers<unknown>();
  load.mockImplementation((id: string, key: string) =>
    id === "school" && key === "plugin" ? slow.promise : remote(id, key),
  );
  const loading = loadModules(catalog);
  await vi.runAllTimersAsync();
  const result = await loading;
  slow.resolve(remote("school", "plugin"));
  await Promise.resolve();
  expect(result.modules.map((item) => item.id)).toEqual(["other"]);
  expect(result.failures.map((item) => item.stage)).toEqual(["plugin", "dependency", "dependency"]);
  expect(overviewApis(result.publicApis)).toEqual({
    school: null,
    timetable: null,
    classbook: null,
  });
  expect(vi.getTimerCount()).toBe(0);
});

it("rejects ambiguous module ownership before loading either remote", async () => {
  load.mockImplementation(remote);
  const duplicate = { ...entry("school"), entry: "/another" };
  await expect(
    loadModules({ ...catalog, modules: [...catalog.modules, duplicate] }),
  ).rejects.toEqual(new ModuleLoadError("catalog"));
  expect(prepare).not.toHaveBeenCalled();
});

it("retains the declared path when a plugin advertises a different one", async () => {
  load.mockImplementation((id: string, key: string) =>
    remote(key === "plugin" && id === "timetable" ? "other" : id, key),
  );
  const result = await loadModules(catalog);
  expect(result.failures[0]).toMatchObject({ stage: "plugin", href: "/app/new-timetable" });
  expect(result.publicApis.has("timetable")).toBe(false);
});
