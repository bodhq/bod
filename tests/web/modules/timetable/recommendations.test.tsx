import type { ComponentProps } from "react";

import { apiClient } from "@core/api/client";
import "@modules/timetable/i18n";
import { PlacementRecommendations } from "@modules/timetable/planning/editor/components/PlacementRecommendations";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { draft } from "./version-fixture";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function option(day: number, penalty: number, verified = true) {
  return {
    reasons: [],
    soft_penalty: penalty,
    verification_complete: verified,
    replacements: [
      {
        teaching_assignment_id: "czech",
        cycle_week_id: "week-a",
        terms: [{ day_of_week: day, time_slot_id: "first", room_id: "D20" + day }],
      },
    ],
  };
}

function choices(candidates: ReturnType<typeof option>[]) {
  const overview = draft();
  const selected = { id: "czech" };
  const model = {
    version: overview.version,
    selected,
    week: overview.cycle_weeks[0],
    weeks: overview.cycle_weeks,
    slots: overview.time_slots,
    assignments: [selected],
    entries: [],
    label: () => "Český jazyk",
    name: (id: string) => id,
  } as unknown as ComponentProps<typeof PlacementRecommendations>["model"];
  const choose = vi.fn();
  const requests: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push(request.clone());
    return Response.json({
      revision: "checked",
      candidates,
      rejected_reasons: [],
      search_complete: false,
      scope: {
        date_from: "2026-09-01",
        date_to: "2027-01-31",
        checked_rules: [],
        unsupported_rules: [],
      },
      evaluated_candidates: 200,
    });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlacementRecommendations model={model} onClose={vi.fn()} onChoose={choose} />
    </QueryClientProvider>,
  );
  return { choose, requests };
}

it("ranks only verified options and forwards the selected replacement for review without writing", async () => {
  const best = option(2, 4);
  const { choose, requests } = choices([option(1, 0, false), best, option(3, 10)]);
  const label = await screen.findByText(/Nejlepší shoda/);
  const row = mustExist(label.closest("li"));
  expect(row).toHaveTextContent("D202");
  expect(screen.getByText(/Některé podmínky/).closest("li")).toHaveTextContent("D201");
  fireEvent.click(within(row).getByRole("button", { name: "Zkontrolovat" }));
  expect(choose).toHaveBeenCalledWith({ revision: "checked", replacements: best.replacements });
  expect(requests).toHaveLength(1);
  expect(mustExist(requests[0]).url).toMatch(/timetable-versions\/v\/placement-recommendations$/);
  expect(await mustExist(requests[0]).json()).toMatchObject({
    teaching_assignment_id: "czech",
    cycle_week_id: "week-a",
    moving_entry_ids: [],
  });
});

it.each([
  true,
  false,
])("does not claim a unique best suggestion for equal scores, verified=%s", async (verified) => {
  choices([option(1, 0, verified), option(2, 0, verified)]);
  await screen.findByText("D201");
  expect(screen.queryByText(/Nejlepší shoda/)).toBeNull();
  expect(screen.queryAllByText(/Některé podmínky/)).toHaveLength(verified ? 0 : 1);
});

it("expands the scope of the search when no placement is available", async () => {
  choices([]);
  await screen.findByText(/nenašlo vhodné umístění/);
  expect(screen.queryByRole("button", { name: "Zkontrolovat" })).toBeNull();
  expect(screen.getByRole("dialog").querySelector("details")).toHaveAttribute("open");
});
