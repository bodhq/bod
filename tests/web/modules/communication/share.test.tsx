import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import { ShareDialog } from "@modules/communication/references/components/ShareRecord";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: base });
  vi.unstubAllGlobals();
});

const body = { source_type: "school_assignments", source_id: "task", conversation_id: "chat" };
const allowed = {
  ...body,
  sharing_available: true,
  source_accessible: true,
  audience_checked: true,
};

function share(preview = {}, announcement = {}, owner = true) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    id: "author",
    permissions: ["communication.use", "assignments.write"],
  } as User);
  const close = vi.fn();
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/references/preview")) return Response.json({ ...allowed, ...preview });
    if (path.endsWith("/assignment-published/preview"))
      return Response.json({
        assignment_id: "task",
        conversation_id: "chat",
        revision: "r1",
        confirmation_available: true,
        conflicts: [],
        ...announcement,
      });
    writes.push({ path, data: await req.json() });
    return Response.json({ conversation_id: "chat", message_id: "sent" });
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmProvider>
        <ShareDialog
          type="school_assignments"
          sourceType="school_assignments"
          sourceId="task"
          title="Pokus"
          status="published"
          isOwner={owner}
          onClose={close}
          target={{ conversationId: "chat", label: "Třída", pending: false }}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { close, writes };
}

const send = (name = "Odeslat do chatu") => screen.getByRole("button", { name });
const announce = "Oznámení zveřejněného úkolu";

it.each([
  { source_id: "other" },
  { conversation_id: "other" },
  { source_type: "other" },
  { source_accessible: false },
  { audience_checked: false },
  { sharing_available: false },
])("rejects a mismatched or incomplete reference preview %j", async (preview) => {
  const { writes } = share(preview);
  await screen.findByText("Záznam nelze sdílet do této konverzace");
  expect(send()).toBeDisabled();
  expect(writes).toEqual([]);
});

it("allows a non-owner to share an approved link but not publish an announcement", async () => {
  const { writes, close } = share({}, {}, false);
  await screen.findByText("Všichni v chatu mají přístup");
  expect(screen.queryByText(announce)).toBeNull();
  fireEvent.click(send());
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toMatchObject([{ path: "/api/v1/communication/references", data: body }]);
});

it.each([
  ["system_post_author_forbidden", /jen jeho autor/],
  ["system_post_source_not_published", /Před oznámením/],
  ["system_post_audience_mismatch", /Někteří členové chatu/],
  ["system_post_source_module_unavailable", /Původní záznam/],
] as const)("checks the announcement audience separately for %s", async (reason, message) => {
  const { writes } = share({}, { conflicts: [{ reason }] });
  await screen.findByText("Všichni v chatu mají přístup");
  fireEvent.click(screen.getByText(announce));
  await screen.findByText(message);
  expect(send("Odeslat oznámení")).toBeDisabled();
  expect(writes).toEqual([]);
});

it("publishes only with the approved revision", async () => {
  const { writes, close } = share();
  fireEvent.click(screen.getByText(announce));
  const submit = send("Odeslat oznámení");
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toMatchObject([
    {
      path: "/api/v1/communication/system-posts/assignment-published",
      data: { conversation_id: "chat", assignment_id: "task", expected_revision: "r1" },
    },
  ]);
});
