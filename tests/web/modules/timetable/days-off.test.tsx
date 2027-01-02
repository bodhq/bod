import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { CalendarBatchHistory } from "@modules/timetable/preparation/calendar/components/CalendarBatchHistory";
import { DaysOffForm } from "@modules/timetable/preparation/calendar/components/DaysOffForm";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { chooseOption, chooseRange } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const planId = "b7ad19b5-31b7-4af0-8563-8ef24315e012";
const batchId = "a1ad19b5-31b7-4af0-8563-8ef24315e099";
const actorId = "c2ad19b5-31b7-4af0-8563-8ef24315e011";
const revisionA = "a".repeat(64);
const revisionB = "b".repeat(64);
const revisionUndo = "c".repeat(64);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

describe("calendar-batches integration", () => {
  it("previews manual days off, skips conflicting days and applies atomically with revision and command_id", async () => {
    const requests: { method: string; url: string; body?: unknown }[] = [];
    const saved = vi.fn();
    vi.stubGlobal("fetch", async (req: Request) => {
      const url = new URL(req.url);
      const raw = req.method === "POST" ? await req.clone().text() : "";
      const body = raw ? JSON.parse(raw) : undefined;
      requests.push({ method: req.method, url: url.pathname + url.search, body });

      if (url.pathname.endsWith("/calendar-batches/proposals")) {
        return Response.json({
          version: "cat-v1",
          regions: ["Plzeň-město"],
          periods: [],
        });
      }
      if (url.pathname.endsWith("/calendar-batches/preview")) {
        const selection = body as { selected_days?: string[] };
        const hasSkip = Array.isArray(selection.selected_days);
        return Response.json({
          revision: hasSkip ? revisionB : revisionA,
          counts: hasSkip ? { add: 2, skip: 1 } : { add: 2, conflict: 1 },
          confirmation_available: hasSkip,
          days: [
            {
              calendar_date: "2026-12-04",
              period: {
                starts_on: "2026-12-04",
                ends_on: "2026-12-09",
                kind: "other",
                source: "manual",
                version: "1",
                reason: "Rekonstrukce",
              },
              from_catalog: false,
              status: "add",
              detail: null,
            },
            {
              calendar_date: "2026-12-07",
              period: {
                starts_on: "2026-12-04",
                ends_on: "2026-12-09",
                kind: "other",
                source: "manual",
                version: "1",
                reason: "Rekonstrukce",
              },
              from_catalog: false,
              status: hasSkip ? "skip" : "conflict",
              detail: hasSkip ? "unselected" : "teaching_day",
            },
            {
              calendar_date: "2026-12-08",
              period: {
                starts_on: "2026-12-04",
                ends_on: "2026-12-09",
                kind: "other",
                source: "manual",
                version: "1",
                reason: "Rekonstrukce",
              },
              from_catalog: false,
              status: "add",
              detail: null,
            },
          ],
        });
      }
      if (url.pathname.endsWith("/calendar-batches") && req.method === "POST") {
        return Response.json({
          teaching_plan_id: planId,
          batch_id: batchId,
          operation: "applied",
          actor_id: actorId,
          recorded_at: "2026-12-01T08:00:00Z",
          days: [],
        });
      }
      return Response.json([]);
    });

    mountWorkspace(
      <DaysOffForm
        plan={{ id: planId }}
        year={{ starts_on: "2026-09-01", ends_on: "2027-09-01" }}
        month="2026-12"
        initialMode="manual"
        onSaved={saved}
        onClose={vi.fn()}
      />,
    );

    await chooseRange(
      screen.getByRole("button", { name: /^Den nebo období/ }),
      "2026-12-04",
      "2026-12-08",
    );
    await chooseOption(screen.getByRole("combobox"), "Jiný důvod");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Rekonstrukce  " } });

    const excludeButton = await screen.findByRole("button", { name: "Vynechat kolizní dny" });
    const submit = screen.getByRole("button", { name: "Uložit dávku (2)" });
    expect(submit).toBeDisabled();

    fireEvent.click(excludeButton);
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);

    await waitFor(() => expect(saved).toHaveBeenCalledWith("2026-12-04"));
    const applyReq = requests.find(
      (item) => item.method === "POST" && item.url.endsWith("/calendar-batches"),
    );
    expect(applyReq?.body).toMatchObject({
      expected_revision: revisionB,
      selected_days: ["2026-12-04", "2026-12-08"],
      periods: [
        {
          starts_on: "2026-12-04",
          ends_on: "2026-12-09",
          kind: "other",
          source: "manual",
          version: "1",
          reason: "Rekonstrukce",
        },
      ],
    });
    expect((applyReq?.body as { command_id?: string } | undefined)?.command_id).toBeTruthy();
  });

  it("loads Czech proposals from server with selected region and sends proposal selection", async () => {
    const requests: { method: string; url: string; body?: unknown }[] = [];
    vi.stubGlobal("fetch", async (req: Request) => {
      const url = new URL(req.url);
      const raw = req.method === "POST" ? await req.clone().text() : "";
      const body = raw ? JSON.parse(raw) : undefined;
      requests.push({ method: req.method, url: url.pathname + url.search, body });

      if (url.pathname.endsWith("/calendar-batches/proposals")) {
        return Response.json({
          version: "cat-v2",
          regions: ["Plzeň-město"],
          periods: [
            {
              starts_on: "2026-10-28",
              ends_on: "2026-10-29",
              kind: "holiday",
              source: "https://example.invalid/law",
              version: "cat-v2",
              proposal_id: "public",
              region: null,
              reason: "Svátek",
            },
            ...(url.searchParams.get("region")
              ? [
                  {
                    starts_on: "2027-02-08",
                    ends_on: "2027-02-15",
                    kind: "vacation",
                    source: "https://example.invalid/msmt",
                    version: "cat-v2",
                    proposal_id: "spring",
                    region: "Plzeň-město",
                    reason: "Jarní prázdniny",
                  },
                ]
              : []),
          ],
        });
      }
      if (url.pathname.endsWith("/calendar-batches/preview")) {
        return Response.json({
          revision: revisionA,
          counts: { add: 1 },
          confirmation_available: true,
          days: [
            {
              calendar_date: "2026-10-28",
              period: {
                starts_on: "2026-10-28",
                ends_on: "2026-10-29",
                kind: "holiday",
                source: "https://example.invalid/law",
                version: "cat-v2",
                proposal_id: "public",
                region: null,
                reason: "Svátek",
              },
              from_catalog: true,
              status: "add",
              detail: null,
            },
          ],
        });
      }
      return Response.json({});
    });

    mountWorkspace(
      <DaysOffForm
        plan={{ id: planId }}
        year={{ starts_on: "2026-09-01", ends_on: "2027-09-01" }}
        month="2026-10"
        initialMode="auto"
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const districtSelect = await screen.findByRole("combobox", {
      name: /Okres školy nebo městská část Prahy/,
    });
    await chooseOption(districtSelect, "Plzeň-město");

    await waitFor(() =>
      expect(
        requests.some(
          (item) =>
            item.method === "POST" &&
            item.url.endsWith("/calendar-batches/preview") &&
            (item.body as { proposals?: { region?: string; version?: string } })?.proposals
              ?.region === "Plzeň-město" &&
            (item.body as { proposals?: { version?: string } })?.proposals?.version === "cat-v2",
        ),
      ).toBe(true),
    );
  });

  it("lists batch history, previews undo and reverts a batch with command_id and expected_revision", async () => {
    useAuthStore.setState({
      user: {
        id: actorId,
        username: "admin",
        display_name: "Admin",
        permissions: ["timetable.edit"],
      } as never,
    });
    const requests: { method: string; url: string; body?: unknown }[] = [];
    vi.stubGlobal("fetch", async (req: Request) => {
      const url = new URL(req.url);
      const raw = req.method === "POST" ? await req.clone().text() : "";
      const body = raw ? JSON.parse(raw) : undefined;
      requests.push({ method: req.method, url: url.pathname + url.search, body });

      if (url.pathname.endsWith("/calendar-batches") && req.method === "GET") {
        return Response.json([
          {
            teaching_plan_id: planId,
            batch_id: batchId,
            operation: "applied",
            actor_id: actorId,
            recorded_at: "2026-12-01T08:00:00Z",
            days: [
              {
                calendar_date: "2026-12-04",
                period: {
                  starts_on: "2026-12-04",
                  ends_on: "2026-12-05",
                  kind: "director_day",
                  source: "manual",
                  version: "1",
                  reason: "Ředitelské volno",
                },
                from_catalog: false,
                status: "add",
                detail: null,
              },
            ],
          },
        ]);
      }
      if (url.pathname.endsWith(`/calendar-batches/${batchId}/undo-preview`)) {
        return Response.json({
          revision: revisionUndo,
          counts: { remove: 1 },
          confirmation_available: true,
          days: [
            {
              calendar_date: "2026-12-04",
              period: {
                starts_on: "2026-12-04",
                ends_on: "2026-12-05",
                kind: "director_day",
                source: "manual",
                version: "1",
                reason: "Ředitelské volno",
              },
              from_catalog: false,
              status: "remove",
              detail: null,
            },
          ],
        });
      }
      if (url.pathname.endsWith(`/calendar-batches/${batchId}/undo`)) {
        return Response.json({
          teaching_plan_id: planId,
          batch_id: batchId,
          operation: "reverted",
          actor_id: actorId,
          recorded_at: "2026-12-01T09:00:00Z",
          days: [],
        });
      }
      return Response.json([]);
    });

    mountWorkspace(<CalendarBatchHistory planId={planId} locked={false} />);

    const undoButton = await screen.findByRole("button", { name: "Vrátit dávku" });
    fireEvent.click(undoButton);

    const confirmButton = await screen.findByRole("button", { name: "Potvrdit vrácení (1)" });
    fireEvent.click(confirmButton);

    await waitFor(() =>
      expect(
        requests.some(
          (item) =>
            item.method === "POST" && item.url.endsWith(`/calendar-batches/${batchId}/undo`),
        ),
      ).toBe(true),
    );
    const undoReq = requests.find((item) => item.url.endsWith(`/calendar-batches/${batchId}/undo`));
    expect(undoReq?.body).toMatchObject({
      teaching_plan_id: planId,
      expected_revision: revisionUndo,
    });
    expect((undoReq?.body as { command_id?: string } | undefined)?.command_id).toBeTruthy();
  });
});
