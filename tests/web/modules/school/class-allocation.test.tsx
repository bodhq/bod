import type {
  ClassAllocationInput,
  ClassAllocationPreview,
  ClassAllocationResult,
} from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { RecordScopeProvider } from "@core/records/scope";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ClassAllocation } from "@modules/school/classes/allocation/views/ClassAllocation";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };
const school_year_id = crypto.randomUUID();
const class_id = crypto.randomUUID();
const student_id = crypto.randomUUID();
const revision = "a".repeat(64);

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole("button", { name });
const confirm = "Vytvořit třídy a zařadit žáky";

async function setup(mode: "ok" | "stale" | "blocked" | "wrong-class" = "ok") {
  const calls: ClassAllocationInput[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/unassigned-students"))
      return Response.json([
        { id: student_id, name: "Eva Bílá", record_code: "P01" },
        { id: "other", name: "Jan Malý", record_code: "P02" },
      ]);
    if (req.method !== "POST") return new Response(null, { status: 404 });
    const body: ClassAllocationInput = await req.json();
    calls.push(body);
    const row = mustExist(body.classes[0]);
    if (path.endsWith("/class-allocation-preview"))
      return Response.json({
        school_year_id,
        effective_on: mode === "stale" ? "2025-01-01" : interval.start,
        preview_revision: revision,
        allocation_method: "balanced_augmenting",
        balance_spread: 0,
        confirmation_available: mode !== "blocked",
        classes: [
          { ...row, assigned_count: 1, conflicts: mode === "blocked" ? ["class_name_exists"] : [] },
        ],
        students: [
          {
            student_id,
            assigned_class_key: row.key,
            name: "Eva Bílá",
            assignment_type: "automatic",
          },
        ],
      } satisfies ClassAllocationPreview);
    if (path.endsWith("/class-allocation-confirm"))
      return Response.json({
        classes: [{ key: row.key, class_id }],
        enrollments: [
          {
            student_id,
            class_id: mode === "wrong-class" ? crypto.randomUUID() : class_id,
            enrollment_id: crypto.randomUUID(),
          },
        ],
      } satisfies ClassAllocationResult);
    return new Response(null, { status: 404 });
  });
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordScopeProvider value={{ defaults: { school_year_id }, interval }}>
        <ConfirmProvider>
          <ClassAllocation onClose={close} />
        </ConfirmProvider>
      </RecordScopeProvider>
    </QueryClientProvider>,
  );
  expect(button("Pokračovat k žákům")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Název třídy/), { target: { value: " 1.A " } });
  fireEvent.click(button("Pokračovat k žákům"));
  await screen.findByText("Eva Bílá");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bila" } });
  expect(screen.queryByText("Jan Malý")).toBeNull();
  fireEvent.click(screen.getByLabelText("Vybrat všechny odpovídající žáky"));
  fireEvent.click(button("Navrhnout rozdělení"));
  return { calls, close };
}

it("creates only the filtered selection, then links to the returned class", async () => {
  const { calls, close } = await setup();
  fireEvent.click(await screen.findByRole("button", { name: confirm }));
  const link = await screen.findByRole("link", { name: "Otevřít třídu" });
  expect(link.getAttribute("href")).toContain("record=" + class_id);
  expect(calls[0]).toMatchObject({
    school_year_id,
    effective_on: interval.start,
    classes: [{ name: "1.A" }],
    students: [{ student_id }],
  });
  expect(calls[1]).toEqual({
    ...calls[0],
    expected_revision: revision,
    command_id: expect.any(String),
  });
  fireEvent.click(button("Dokončit"));
  expect(close).toHaveBeenCalledOnce();
});

it("disables creation for a class name collision", async () => {
  const { calls } = await setup("blocked");
  await screen.findByText(/Třída s tímto názvem/);
  expect(button(confirm)).toBeDisabled();
  expect(calls).toHaveLength(1);
});

it("rejects a preview for another effective date", async () => {
  await setup("stale");
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: confirm })).toBeNull();
});

it("does not claim success when enrollment is in a different class", async () => {
  await setup("wrong-class");
  fireEvent.click(await screen.findByRole("button", { name: confirm }));
  await screen.findByRole("alert");
  expect(screen.queryByText(/zařazení žáků jsou uložené/)).toBeNull();
});
