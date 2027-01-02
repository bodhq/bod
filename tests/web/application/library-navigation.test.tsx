import { ModuleCatalog } from "@application/catalog";
import "@application/i18n";
import { useModuleLibrary } from "@application/module-library/hooks/useModuleLibrary";
import { pluginCatalogQuery } from "@core/modules/catalog";
import { BrowserRouter } from "@core/routing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@application/module-library/community", () => {
  const base = {
    id: "club",
    title: "Klub",
    license: "MIT",
    publisher: "school",
    web: true,
    core: "1.0.0",
    status: "listed",
  };
  return {
    plans: [],
    index: { revision: 3 },
    releases: new Map([
      [
        "club",
        [
          { ...base, version: "3.0.0", core: "2.0.0", requires: [], permissions: {} },
          {
            ...base,
            version: "2.0.0",
            requires: ["roster"],
            permissions: { read: "Číst", add: "Přidat" },
          },
          {
            ...base,
            version: "1.0.0",
            status: "withdrawn",
            requires: ["legacy"],
            permissions: { read: "Zobrazit", edit: "Upravit" },
          },
        ],
      ],
    ]),
  };
});

const initial = location.href;
afterEach(() => {
  cleanup();
  history.replaceState(null, "", initial);
});

function library(query: string) {
  history.replaceState(null, "", "/app/library?" + query);
  const client = new QueryClient();
  const base = { version: "1.2.0", roles: {}, role_contexts: {}, entry: "/entry.js" };
  client.setQueryData(pluginCatalogQuery.queryKey, {
    core_version: "1.0.0",
    modules: [
      { ...base, id: "roster", title: "Matrika", requires: [] },
      { ...base, id: "club", title: "Klub", requires: ["roster"] },
    ],
  });
  return renderHook(useModuleLibrary, {
    wrapper: ({ children }) => (
      <BrowserRouter>
        <QueryClientProvider client={client}>
          <ModuleCatalog.Provider
            value={{
              modules: [],
              failures: [
                {
                  id: "club",
                  title: "Klub",
                  href: "/club",
                  stage: "dependency",
                  dependencyId: "roster",
                },
              ],
            }}
          >
            {children}
          </ModuleCatalog.Provider>
        </QueryClientProvider>
      </BrowserRouter>
    ),
  }).result;
}

it("traces a failed dependency in both directions without exposing a broken route", () => {
  const view = library("moduleId=club");
  expect(view.current.current).toMatchObject({
    status: "failed",
    dependency: { id: "roster", label: "Matrika" },
    href: undefined,
  });
  act(() => view.current.search("matrika"));
  expect(view.current.visible.map((row) => row.value)).toContain("club");
  act(() => view.current.inspectDependency("roster"));
  expect(view.current.query).toBe("");
  expect(view.current.current?.details).toContainEqual(
    expect.objectContaining({ key: "requiredBy", value: "Klub" }),
  );
  act(() => view.current.changeSection("community"));
  expect(view.current.current).toBeUndefined();
  expect(view.current.section).toBe("community");
});

it("prefers the compatible release and explains permission and dependency changes", () => {
  const view = library("library=community&moduleId=club");
  expect(view.current.release?.version).toBe("2.0.0");
  expect(view.current.current?.details.map((row) => row.key)).toEqual(
    expect.arrayContaining([
      "addedPermissions",
      "removedPermissions",
      "renamedPermissions",
      "addedDependencies",
      "removedDependencies",
      "unknown",
    ]),
  );
  act(() => view.current.release?.select("1.0.0"));
  expect(view.current.current?.status).toBe("withdrawn");
  expect(view.current.current?.href).toBeUndefined();
  act(() => view.current.search("3.0.0"));
  expect(view.current.visible.map((row) => row.value)).toEqual(["club"]);
});
