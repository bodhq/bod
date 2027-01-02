import type { ReactNode } from "react";

import { useModuleCatalog } from "@application/hooks/useModuleCatalog";
import { pluginCatalogQuery } from "@core/modules/catalog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const catalog = {
  core_version: "1",
  modules: [
    {
      id: "school",
      version: "1",
      title: "School",
      requires: [],
      entry: "/school",
      roles: {},
      role_contexts: {},
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function openCatalog() {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
  client.setQueryData(pluginCatalogQuery.queryKey, catalog);
  const read = vi.spyOn(pluginCatalogQuery, "queryFn").mockResolvedValue(catalog);
  const hook = renderHook(useModuleCatalog, {
    initialProps: true,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { ...hook, read };
}

it("drops a disabled module on return even if the user's role did not change", async () => {
  const { result, read } = openCatalog();
  expect(result.current.plugins).toEqual(catalog);
  read.mockResolvedValueOnce({ ...catalog, modules: [] });
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(result.current.plugins?.modules).toEqual([]));
});

it("hides stale entries after a failed history restore and recovers on return", async () => {
  const { result, read } = openCatalog();
  read.mockRejectedValueOnce(new Error("offline"));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.plugins).toBeUndefined();
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(result.current.plugins).toEqual(catalog));
});

it("preserves the catalog reference on equal replies and ignores returns after logout", async () => {
  const { result, read, rerender } = openCatalog();
  const first = result.current.plugins;
  read.mockResolvedValueOnce(structuredClone(catalog));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: false }));
  expect(read).not.toHaveBeenCalled();
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  expect(result.current.plugins).toBe(first);
  rerender(false);
  expect(result.current.plugins).toBeUndefined();
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  expect(read).toHaveBeenCalledTimes(1);
});

it("supersedes a pending response when the user returns a second time", async () => {
  const { result, read } = openCatalog();
  let resolve!: (value: typeof catalog) => void;
  read
    .mockReturnValueOnce(
      new Promise<typeof catalog>((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce({ ...catalog, modules: [] });
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  resolve(catalog);
  await waitFor(() => expect(result.current.plugins?.modules).toEqual([]));
});
