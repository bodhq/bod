import type { PlanningCommand, TimetableIssue } from "@bod/api-client/types.gen";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { PublishDialog } from "@modules/timetable/planning/versions/components/PublishDialog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";
import { draft } from "./version-fixture";

const originalBase = apiClient.getConfig().baseUrl;
const initialSession = useAuthStore.getState().sessionVersion;
const switchSession = () => useAuthStore.setState({ sessionVersion: initialSession + 1 });
const overview = draft();
const published = {
  ...overview.version,
  status: "published",
  published_at: "2026-08-29T08:00:00Z",
};
const path = `/api/v1/timetable/timetable-versions/${overview.version.id}`;
const read = `GET ${path}/overview`;
const write = `POST ${path}/publish-command`;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: originalBase });
  useAuthStore.setState({ sessionVersion: initialSession });
});

function openReview(
  responses: Array<() => Response | Promise<Response>>,
  warnings: TimetableIssue[] = [],
  source = overview,
) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const calls: string[] = [];
  const commands: PlanningCommand[] = [];
  const onClose = vi.fn();
  const onReview = vi.fn();
  vi.stubGlobal("fetch", async (request: Request) => {
    calls.push(`${request.method} ${new URL(request.url).pathname}`);
    if (request.method === "POST") commands.push(await request.json());
    const respond = responses.shift();
    if (!respond) throw new Error("Unplanned publication request");
    return respond();
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PublishDialog
        overview={source}
        from={source.version.valid_from ?? ""}
        to={source.version.valid_to ?? "2027-09-01"}
        warnings={warnings}
        context={undefined}
        onClose={onClose}
        onReview={onReview}
      />
    </QueryClientProvider>,
  );
  const submit = screen.getByRole("button", { name: "Zveřejnit rozvrh" });
  expect(calls).toEqual([]);
  return { submit, calls, commands, onClose, onReview };
}

it("requires explicit acknowledgement and publishes only the revision shown in the review", async () => {
  const dialog = openReview(
    [() => Response.json(overview), () => Response.json(published)],
    [{ code: "room_missing", severity: "warning", message: "Chybí učebna" }],
  );
  expect(screen.getByText(overview.version.name)).toBeVisible();
  expect(dialog.submit).toBeDisabled();
  fireEvent.click(dialog.submit);
  expect(dialog.calls).toEqual([]);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(dialog.submit);
  await waitFor(() => expect(dialog.onClose).toHaveBeenCalledOnce());
  expect(dialog.calls).toEqual([read, write]);
  expect(dialog.commands).toEqual([
    { command_id: expect.any(String), expected_revision: overview.revision },
  ]);
});

it.each([
  ["a different version", { ...overview.version, id: "another" }],
  ["a different plan", { ...overview.version, teaching_plan_id: "another" }],
  ["an archived version", { ...overview.version, status: "archived" }],
  ["a concurrent publication", published],
])("never takes credit for %s on initial read", async (_, version) => {
  const dialog = openReview([() => Response.json({ ...overview, version })]);
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(dialog.calls).toEqual([read]);
  expect(dialog.submit).toBeDisabled();
  expect(dialog.onClose).not.toHaveBeenCalled();
});

it.each([
  { ...published, id: "another" },
  { ...published, valid_from: "2026-10-01" },
  { ...published, valid_to: "2026-12-01" },
  { ...published, status: "draft" },
])("rejects a mismatched publication receipt %#", async (receipt) => {
  const dialog = openReview([() => Response.json(overview), () => Response.json(receipt)]);
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(dialog.calls).toEqual([read, write]);
  expect(dialog.onClose).not.toHaveBeenCalled();
});

it("does not reconcile another planner's room change as our interrupted publication", async () => {
  const dialog = openReview([
    () => Response.json(overview),
    () => {
      throw new TypeError("Connection reset");
    },
    () =>
      Response.json({
        ...overview,
        version: published,
        revision: "later",
        entries: overview.entries.map((entry) => ({ ...entry, room_id: "another" })),
      }),
  ]);
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  fireEvent.click(dialog.submit);
  await waitFor(() => expect(dialog.calls).toEqual([read, write, read]));
  await waitFor(() => expect(dialog.submit).toBeDisabled());
  expect(dialog.onClose).not.toHaveBeenCalled();
});

it("accepts the server filling in the school year end for an open interval", async () => {
  const source = draft();
  source.version.valid_to = null;
  const dialog = openReview(
    [() => Response.json(source), () => Response.json({ ...published, valid_to: "2027-09-01" })],
    [],
    source,
  );
  fireEvent.click(dialog.submit);
  await waitFor(() => expect(dialog.onClose).toHaveBeenCalledOnce());
  expect(dialog.calls).toEqual([read, write]);
});

it("requires a fresh review after another planner changes the draft", async () => {
  const dialog = openReview([() => Response.json({ ...overview, revision: "new-revision" })]);
  fireEvent.click(dialog.submit);
  const back = await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(dialog.submit).toBeDisabled();
  fireEvent.click(dialog.submit);
  fireEvent.click(back);
  expect(dialog.calls).toEqual([read]);
  expect(dialog.onReview).toHaveBeenCalledOnce();
  expect(dialog.onClose).not.toHaveBeenCalled();
});

it.each([
  "before read",
  "during read",
  "during write",
])("rejects a session change %s", async (phase) => {
  const dialog = openReview([
    () => {
      if (phase === "during read") switchSession();
      return Response.json(overview);
    },
    () => {
      switchSession();
      return Response.json(published);
    },
  ]);
  if (phase === "before read") switchSession();
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  const expected = { "before read": [], "during read": [read], "during write": [read, write] };
  expect(dialog.calls).toEqual(expected[phase as keyof typeof expected]);
  expect(dialog.onClose).not.toHaveBeenCalled();
});

it.each([
  true,
  false,
])("reconciles an interrupted response when published is %s", async (committed) => {
  const dialog = openReview([
    () => Response.json(overview),
    () => {
      throw new TypeError("Connection reset");
    },
    () =>
      Response.json(committed ? { ...overview, version: published, revision: "next" } : overview),
    () => Response.json(published),
  ]);
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(dialog.onClose).not.toHaveBeenCalled();
  expect(dialog.calls).toEqual([read, write]);
  fireEvent.click(dialog.submit);
  await waitFor(() => expect(dialog.onClose).toHaveBeenCalledOnce());
  expect(dialog.calls).toEqual(committed ? [read, write, read] : [read, write, read, write]);
  if (!committed) expect(dialog.commands[1]).toEqual(dialog.commands[0]);
});

it("requires a fresh review when the plan differs despite an identical version and revision", async () => {
  const dialog = openReview([
    () => Response.json({ ...overview, plan: { ...overview.plan, id: "another" } }),
  ]);
  fireEvent.click(dialog.submit);
  await screen.findByRole("button", { name: "Vrátit se ke kontrole" });
  expect(dialog.calls).toEqual([read]);
  expect(dialog.submit).toBeDisabled();
  expect(dialog.onClose).not.toHaveBeenCalled();
});
