import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { Application } from "@application/Application";
import { loadModules } from "@application/installed-modules";
import { useAuthStore } from "@core/auth/store";
import { pluginCatalogQuery } from "@core/modules/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { version } from "../../../apps/web/package.json";
import { modules } from "../fixtures/catalog";
import { mustExist } from "../must-exist";
import { render } from "../render";

vi.mock("@application/installed-modules", async (original) => ({
  ...(await original<typeof import("@application/installed-modules")>()),
  loadModules: vi.fn(),
}));

vi.mock("@core/auth/hooks/useSessionCheck", () => ({
  useSessionCheck: () => ({ state: "ready", user: useAuthStore.getState().user }),
}));
vi.mock("@core/shell/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
  vi.mocked(loadModules).mockReset();
});

const user = { id: "reader", active_role: "admin", permissions: ["school.manage"] } as User;
const path = "/app/school";

function open(mode: string) {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  history.replaceState(null, "", path);
  useAuthStore.setState({ user: { ...user, must_change_password: mode === "password" } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const query = vi.spyOn(pluginCatalogQuery, "queryFn").mockResolvedValue({
    core_version: version,
    modules: [
      {
        id: "rooms",
        title: "Učebny",
        version,
        entry: "/rooms",
        requires: [],
        roles: {},
        role_contexts: {},
      },
    ],
  });
  if (mode === "offline") query.mockRejectedValue(new Error("internal-secret"));
  const page = vi.fn(() => {
    if (mode === "broken") throw new Error("internal-secret");
    return <div>Citlivý obsah</div>;
  });
  vi.mocked(loadModules).mockResolvedValue({
    modules: [
      {
        ...mustExist(modules.find((module) => module.id === "school")),
        canAccess: (can) => can("school.manage"),
        pages: [{ path, component: page }],
      },
    ],
    publicApis: new Map(),
    extensions: {},
    failures:
      mode === "dependency"
        ? [{ id: "school", title: "Škola", href: path, stage: "dependency", dependencyId: "rooms" }]
        : [],
  });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <Application />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { page, query };
}

it.each([
  ["offline", /Seznam agend je dočasně nedostupný/],
  ["dependency", /K otevření je potřeba agenda Učebny/],
  ["password", /Nastavte si vlastní heslo/],
] as const)("never mounts the destination on %s", async (mode, message) => {
  const { page, query } = open(mode);
  expect(await screen.findByText(message)).toBeVisible();
  expect(page).not.toHaveBeenCalled();
  if (mode === "password") expect(query).not.toHaveBeenCalled();
  expect(document.body).not.toHaveTextContent("internal-secret");
});

it("removes the open module on revocation and restores it when permission returns", async () => {
  open("available");
  expect(await screen.findByText("Citlivý obsah")).toBeVisible();
  act(() => useAuthStore.setState({ user: { ...user, permissions: [] } }));
  expect(await screen.findByText("K této agendě nemáte oprávnění")).toBeVisible();
  expect(screen.queryByText("Citlivý obsah")).toBeNull();
  act(() => useAuthStore.setState({ user }));
  expect(await screen.findByText("Citlivý obsah")).toBeVisible();
});

it("contains module rendering errors without showing the private cause", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  open("broken");
  expect(await screen.findByText("Stránku se nepodařilo zobrazit")).toBeVisible();
  expect(document.body).not.toHaveTextContent("internal-secret");
  expect(errors).toHaveBeenCalled();
});
