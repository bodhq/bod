import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { SchoolAdministration } from "@modules/school/administration/views/SchoolAdministration";
import { definition } from "@modules/school/module";
import { SchoolWorkspace } from "@modules/school/workspace/views/SchoolWorkspace";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../fixtures/catalog";
import { render } from "../render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: "" });
  useAuthStore.setState({ user: null });
  window.history.replaceState(null, "", "/");
});

function openReports(permissions: string[], read: boolean, write: boolean, withCollection = false) {
  const paths: string[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({ user: { id: "clerk", active_role: "clerk", permissions } as User });
  window.history.replaceState(
    null,
    "",
    "/app/school?schoolArea=administration&adminSection=collections",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname.replace("/api/v1/registry/", "");
      paths.push(path);
      if (path === "report-profiles/access")
        return Response.json({ read, write, approve: write, history: write, export: write });
      if (path === "organizations")
        return Response.json([{ id: "organization", name: "Organizace" }]);
      if (path.endsWith("institutions"))
        return Response.json([{ id: "school", name: "Škola", izo: "123456789" }]);
      if (path === "collections")
        return Response.json(
          withCollection
            ? [
                {
                  id: "collection",
                  collection_code: "M8",
                  reference_date: "2026-09-30",
                  profile_id: "m8",
                  status: "validated",
                },
              ]
            : [],
        );
      if (path === "collections/collection/validation") return Response.json({ issues: [] });
      if (path === "report-profiles")
        return Response.json([{ id: "m8", version: "M8", reference_date: "2026-09-30" }]);
      if (path.endsWith("/records"))
        return Response.json([
          {
            id: "record",
            student_name: "Žák",
            school_part: "01",
            version: 1,
            effective_from: "2026-09-01",
            source_reference: "Zdroj M8",
            attributes: { TRIDA: "1.A", RODC: "skryté číslo" },
          },
        ]);
      throw new Error(path);
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <SchoolWorkspace
          renderAdministration={(section, onProfile) => (
            <SchoolAdministration section={section} onProfile={onProfile} />
          )}
          renderResource={() => null}
        />
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  return paths;
}

it("lets report readers inspect M8 without requesting the student directory or approval history", async () => {
  expect(definition.canAccess?.((key) => key === "registry.report.read", null)).toBe(true);
  const paths = openReports(["registry.report.read"], true, false);
  expect(await screen.findByText("Žádné připravené podklady")).toBeVisible();
  expect(screen.queryByText("Připravit podklad")).toBeNull();
  fireEvent.click(screen.getByText("Výkaz M8"));
  expect(await screen.findByText("Údaje žáků")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: /Zobrazit výkazový záznam/ }));
  expect(screen.getByText("1.A")).toBeVisible();
  expect(screen.queryByText("skryté číslo")).toBeNull();
  expect(paths).toEqual([
    "report-profiles/access",
    "report-profiles/institutions",
    "collections",
    "report-profiles",
    "report-profiles/m8/records",
  ]);
});

it("keeps collection creation available to legacy managers", async () => {
  openReports(["registry.manage"], true, true);
  expect(await screen.findByText("Připravit podklad")).toBeVisible();
});

it("does not grant split managers report access from registry.manage", async () => {
  const paths = openReports(["registry.manage"], false, false);
  expect(await screen.findByText("K této agendě nemáte oprávnění")).toBeVisible();
  expect(screen.queryByText("Příprava výkazů")).toBeNull();
  expect(paths).not.toContain("collections");
});

it("never loads snapshots or external test history for a report reader", async () => {
  const paths = openReports(["registry.report.read"], true, false, true);
  fireEvent.click(await screen.findByRole("button", { name: /Otevřít podklad/ }));
  expect(await screen.findByText("Zkontrolovat strukturu XML")).toBeVisible();
  expect(screen.queryByText("Externí testování")).toBeNull();
  expect(paths.filter((path) => path.startsWith("collections/"))).toEqual([
    "collections/collection/validation",
  ]);
});
