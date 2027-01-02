import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { DaysOffForm } from "@modules/timetable/preparation/calendar/components/DaysOffForm";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { chooseOption, chooseRange } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const id = "b7ad19b5-31b7-4af0-8563-8ef24315e012";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

async function prepare(result: "ok" | "failure" | "switch") {
  const writes: Request[] = [];
  const saved = vi.fn();
  vi.stubGlobal("fetch", async (req: Request) => {
    writes.push(req.clone());
    if (result === "failure" && writes.length === 2) return Response.json({}, { status: 503 });
    if (result === "switch" && writes.length === 1)
      useAuthStore.setState((s) => ({ sessionVersion: s.sessionVersion + 1 }));
    return Response.json({});
  });
  mountWorkspace(
    <DaysOffForm
      plan={{ id }}
      year={{ starts_on: "2026-09-01", ends_on: "2027-09-01" }}
      days={[{ calendar_date: "2026-12-07", is_teaching_day: true, reason: "Exkurze" }]}
      month="2026-12"
      initialMode="manual"
      onSaved={saved}
      onClose={vi.fn()}
    />,
  );
  await chooseRange(
    screen.getByRole("button", { name: /^Den nebo období/ }),
    "2026-12-04",
    "2026-12-09",
  );
  expect(screen.getByText(/Exkurze/)).toBeVisible();
  return { writes, saved, submit: screen.getByRole("button", { name: "Uložit volno (3)" }) };
}

it("preserves existing exceptions and weekends and trims the custom reason on every day", async () => {
  const { writes, saved, submit } = await prepare("ok");
  await chooseOption(screen.getByRole("combobox"), "Jiný důvod");
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Rekonstrukce  " } });
  fireEvent.click(submit);
  await waitFor(() => expect(saved).toHaveBeenCalledWith("2026-12-04"));
  expect(await Promise.all(writes.map((r) => r.json()))).toEqual(
    ["04", "08", "09"].map((day) => ({
      teaching_plan_id: id,
      calendar_date: "2026-12-" + day,
      is_teaching_day: false,
      reason: "Rekonstrukce",
    })),
  );
});

it.each(["failure", "switch"] as const)("stops the batch after %s", async (result) => {
  const { writes, saved, submit } = await prepare(result);
  fireEvent.click(submit);
  expect(await screen.findByText(/Server potvrdil 1 z 3/)).toBeVisible();
  expect(writes).toHaveLength(result === "switch" ? 1 : 2);
  expect(saved).not.toHaveBeenCalled();
});
