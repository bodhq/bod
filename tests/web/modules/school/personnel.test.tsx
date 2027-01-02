import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/school/i18n";
import { PersonnelView } from "@modules/school/personnel/views/PersonnelView";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";

const baseUrl = apiClient.getConfig().baseUrl;
const orgId = "11111111-1111-4111-8111-111111111111";
const instId = "22222222-2222-4222-8222-222222222222";
const wpId = "33333333-3333-4333-8333-333333333333";
const personId = "44444444-4444-4444-8444-444444444444";
const empId = "55555555-5555-4555-8555-555555555555";
const revEmp = "a".repeat(64);
const revSum = "b".repeat(64);
const revPer = "c".repeat(64);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function setUser(permissions: string[]) {
  useAuthStore.setState({
    user: {
      id: "99999999-9999-4999-8999-999999999999",
      person_id: personId,
      username: "hr",
      display_name: "Jana Personalistka",
      permissions,
    } as never,
  });
}

describe("school personnel integration", () => {
  it("integrates all 11 school/personnel endpoints across workplaces, employments, capacity and summaries", async () => {
    setUser([
      "registry.manage",
      "personnel.read",
      "personnel.write",
      "personnel.export",
      "personnel.planning",
    ]);

    const calls: { method: string; path: string; body?: unknown }[] = [];
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    vi.stubGlobal("fetch", async (req: Request) => {
      const url = new URL(req.url);
      const raw = req.method === "POST" ? await req.clone().text() : "";
      const body = raw ? JSON.parse(raw) : undefined;
      calls.push({ method: req.method, path: url.pathname, body });

      if (url.pathname === "/api/v1/registry/organizations") {
        return Response.json([{ id: orgId, name: "SPŠE Plzeň", revision: revSum }]);
      }
      if (url.pathname === "/api/v1/registry/institutions") {
        return Response.json([{ id: instId, organization_id: orgId, name: "Hlavní budova" }]);
      }
      if (url.pathname === "/api/v1/school/personnel/workplaces" && req.method === "GET") {
        return Response.json([
          { id: wpId, institution_id: instId, code: "HB", name: "Koterovská" },
        ]);
      }
      if (url.pathname === "/api/v1/school/personnel/workplaces" && req.method === "POST") {
        return Response.json(
          { id: "66666666-6666-4666-8666-666666666666", ...(body as object) },
          { status: 201 },
        );
      }
      if (url.pathname === "/api/v1/school/personnel/employments" && req.method === "GET") {
        return Response.json([
          {
            id: empId,
            organization_id: orgId,
            workplace_id: wpId,
            person_id: personId,
            position: "Učitel informatiky",
            valid_from: "2026-09-01",
            valid_to: null,
            amount: "1.0000",
            unit: "fte",
            teaching_periods: 21,
            source: "hr",
            reference: "SML-01",
            corrects_id: null,
            correction_reason: null,
            version: 1,
            recorded_at: "2026-09-01T08:00:00Z",
            recorded_by: personId,
            revision: revEmp,
          },
        ]);
      }
      if (url.pathname === "/api/v1/school/personnel/employments" && req.method === "POST") {
        return Response.json(
          {
            id: "77777777-7777-4777-8777-777777777777",
            ...(body as object),
            version: 2,
            recorded_at: "2026-09-02T08:00:00Z",
            recorded_by: personId,
            revision: revSum,
          },
          { status: 201 },
        );
      }
      if (url.pathname === "/api/v1/school/personnel/teaching-capacity") {
        return Response.json([
          {
            person_id: personId,
            workplace_id: wpId,
            valid_from: "2026-09-01",
            valid_to: null,
            teaching_periods: 21,
          },
        ]);
      }
      if (url.pathname === "/api/v1/school/personnel/summary") {
        return Response.json({
          organization_id: orgId,
          as_of: "2026-10-01",
          revision: revSum,
          organization: {
            people: 1,
            relationships: 1,
            amounts: { fte: "1.0000" },
            teaching_periods: 21,
          },
          workplaces: {
            [wpId]: {
              people: 1,
              relationships: 1,
              amounts: { fte: "1.0000" },
              teaching_periods: 21,
            },
          },
        });
      }
      if (url.pathname === "/api/v1/school/personnel/summary/export-preview") {
        return Response.json({ organization_id: orgId, as_of: "2026-10-01", revision: revSum });
      }
      if (url.pathname === "/api/v1/school/personnel/summary/export") {
        return Response.json({
          organization_id: orgId,
          as_of: "2026-10-01",
          revision: revSum,
          organization: {
            people: 1,
            relationships: 1,
            amounts: { fte: "1.0000" },
            teaching_periods: 21,
          },
          workplaces: {},
        });
      }
      if (url.pathname === "/api/v1/school/personnel/summary/compare") {
        return Response.json({
          matches: true,
          organization_fields: [],
          missing_workplaces: [],
          unknown_workplaces: [],
          changed_workplaces: {},
        });
      }
      if (url.pathname === "/api/v1/school/personnel/summary/period") {
        return Response.json({
          organization_id: orgId,
          valid_from: "2026-09-01",
          valid_to: "2026-10-01",
          revision: revPer,
          periods: [
            {
              valid_from: "2026-09-01",
              valid_to: "2026-10-01",
              organization: {
                people: 1,
                relationships: 1,
                amounts: { fte: "1.0000" },
                teaching_periods: 21,
              },
              workplaces: {},
            },
          ],
        });
      }
      if (url.pathname === "/api/v1/school/personnel/summary/period/compare") {
        return Response.json({ matches: true, differences: [] });
      }
      return Response.json([]);
    });

    mountWorkspace(<PersonnelView onProfile={vi.fn()} />);

    // 1. Workplaces list + create
    expect(await screen.findByText("Koterovská")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Přidat pracoviště" }));
    fireEvent.change(screen.getByLabelText(/Kód pracoviště/), { target: { value: "DL" } });
    fireEvent.change(screen.getByLabelText(/Název pracoviště/), { target: { value: "Dílny" } });
    fireEvent.click(screen.getByRole("button", { name: "Uložit" }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === "POST" && c.path === "/api/v1/school/personnel/workplaces"),
      ).toBe(true),
    );

    // 2. Employments history + correction
    fireEvent.click(screen.getByRole("radio", { name: "Pracovní vztahy" }));
    expect(await screen.findByText("Učitel informatiky")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Opravit vztah" }));
    fireEvent.change(screen.getByLabelText(/Důvod opravy/), {
      target: { value: "Úprava úvazku" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Uložit" }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === "POST" &&
            c.path === "/api/v1/school/personnel/employments" &&
            (c.body as { corrects_id?: string; expected_revision?: string })?.corrects_id ===
              empId &&
            (c.body as { expected_revision?: string })?.expected_revision === revEmp,
        ),
      ).toBe(true),
    );

    // 3. Teaching capacity
    fireEvent.click(screen.getByRole("radio", { name: "Výuková kapacita" }));
    expect(await screen.findByText("Celkem vyučovacích hodin")).toBeVisible();

    // 4. Summary + Export Preview + Export + Summary Compare + Period Summary + Period Compare
    fireEvent.click(screen.getByRole("radio", { name: "Souhrny a export" }));
    expect(await screen.findByText(/Revize souhrnu/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Připravit export" }));
    const confirmExport = await screen.findByRole("button", { name: "Potvrdit a stáhnout JSON" });
    fireEvent.click(confirmExport);
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.method === "POST" && c.path === "/api/v1/school/personnel/summary/export",
        ),
      ).toBe(true),
    );

    fireEvent.click(screen.getByRole("button", { name: "Porovnat s podkladem" }));
    fireEvent.click(screen.getByRole("button", { name: "Spustit porovnání" }));
    expect(
      await screen.findByText("Porovnávaný souhrn přesně odpovídá evidenci školy."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Zpět na seznam" }));

    fireEvent.click(screen.getByRole("button", { name: "Porovnat období s podkladem" }));
    fireEvent.click(screen.getByRole("button", { name: "Spustit porovnání" }));
    expect(
      await screen.findByText("Všechny úseky období odpovídají evidenci školy."),
    ).toBeVisible();

    const hitEndpoints = new Set(calls.map((c) => `${c.method} ${c.path}`));
    for (const expected of [
      "GET /api/v1/school/personnel/workplaces",
      "POST /api/v1/school/personnel/workplaces",
      "GET /api/v1/school/personnel/employments",
      "POST /api/v1/school/personnel/employments",
      "GET /api/v1/school/personnel/teaching-capacity",
      "GET /api/v1/school/personnel/summary",
      "GET /api/v1/school/personnel/summary/export-preview",
      "POST /api/v1/school/personnel/summary/export",
      "POST /api/v1/school/personnel/summary/compare",
      "GET /api/v1/school/personnel/summary/period",
      "POST /api/v1/school/personnel/summary/period/compare",
    ]) {
      expect(hitEndpoints.has(expected), expected).toBe(true);
    }
  });

  it("does not request registry organizations without registry.manage permission", async () => {
    setUser(["personnel.planning"]);
    const fetchSpy = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetchSpy);

    mountWorkspace(<PersonnelView onProfile={vi.fn()} />);

    expect(await screen.findByLabelText(/Identifikátor organizace/)).toBeVisible();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
