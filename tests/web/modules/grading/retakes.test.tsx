import { apiClient } from "@core/api/client";
import "@modules/grading/i18n";
import { Retakes } from "@modules/grading/retakes/components/Retakes";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { grade } from "../../fixtures/teaching";
import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const mark = { ...grade, status: "published" as const };
const plan = {
  id: "plan",
  revision: "a".repeat(64),
  status: "draft",
  mode: "replace",
  original_grade_id: mark.id,
  retake_grade_id: "new",
  reason: "Druhá práce",
};

function setup(preview = plan) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (path.endsWith("/impact"))
      return Response.json({
        plan: preview,
        average_before: "3.25",
        average_after: "2.75",
        scope: "own",
        original_revision: "b".repeat(64),
        retake_revision: "c".repeat(64),
      });
    return Response.json(path.endsWith("/retake-plans") ? [plan] : []);
  });
  return { writes, view: mount(<Retakes grade={mark} />) };
}

async function review() {
  fireEvent.click(await screen.findByRole("button", { name: "Posoudit dopad opravy" }));
}

it("applies the reviewed revisions of both grades to the selected plan", async () => {
  const { writes } = setup();
  await review();
  await screen.findByText("2,75");
  fireEvent.click(screen.getByRole("button", { name: "Použít opravu" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/retake-plans\/plan\/apply$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: plan.revision,
    original_revision: "b".repeat(64),
    retake_revision: "c".repeat(64),
  });
});

it.each([
  { revision: "d".repeat(64) },
  { retake_grade_id: "other" },
  { status: "cancelled" },
])("blocks a mismatched preview %o", async (change) => {
  setup({ ...plan, ...change });
  await review();
  await screen.findByText(/Výsledky se mezitím změnily/);
  expect(screen.getByRole("button", { name: "Použít opravu" })).toBeDisabled();
  expect(screen.queryByText("2,75")).toBeNull();
});

it("does not keep a cancellation open on another student's grade", async () => {
  const { view } = setup();
  await review();
  await screen.findByText("2,75");
  fireEvent.click(screen.getByRole("button", { name: "Zrušit návrh opravy" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Omyl" } });
  view.rerender(<Retakes grade={{ ...mark, id: "other", student_id: "other" }} />);
  await screen.findByText("Žádná oprava hodnocení");
  expect(screen.queryByRole("dialog")).toBeNull();
});
