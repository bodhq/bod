import { useInstalledModules } from "@application/hooks/useInstalledModules";
import { loadModules, ModuleLoadError } from "@application/installed-modules";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { version } from "../../../apps/web/package.json";

const catalog = { core_version: version, modules: [] };

afterEach(() => {
  vi.restoreAllMocks();
});

it("can load matching modules with storage disabled", async () => {
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  await expect(loadModules(catalog)).resolves.toMatchObject({ modules: [] });
});

it("does not enter a reload loop with storage disabled", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  await expect(loadModules({ ...catalog, core_version: "old" })).rejects.toEqual(
    new ModuleLoadError("versionMismatch"),
  );
});

it("drops a failed or previously loaded catalog when the session changes", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  const { result, rerender } = renderHook(
    (source: typeof catalog | undefined) => useInstalledModules(source),
    { initialProps: { ...catalog, core_version: "old" } },
  );
  await waitFor(() => expect(result.current.error).toBe("versionMismatch"));
  rerender(catalog);
  expect(result.current.error).toBeUndefined();
  await waitFor(() => expect(result.current.loaded?.modules).toEqual([]));
  rerender(undefined);
  expect(result.current.loaded).toBeUndefined();
});

it("ignores a load that completes after sign-out", async () => {
  const { result, rerender } = renderHook(
    (source: typeof catalog | undefined) => useInstalledModules(source),
    { initialProps: catalog },
  );
  rerender(undefined);
  await act(async () => {});
  expect(result.current.loaded).toBeUndefined();
  expect(result.current.error).toBeUndefined();
});
