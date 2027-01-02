import type { CorrectionRead } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/school/i18n";
import { VerifyRecord } from "@modules/school/identity/views/VerifyRecord";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>("node:crypto");
const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: base });
});

const request: CorrectionRead = {
  authority_valid: true,
  expires_at: "2027-01-01T10:00:00Z",
  field: "legal_name",
  has_proposal: true,
  id: "request",
  reason: null,
  record_revision: "record",
  revision: "r1",
  status: "submitted",
  student_id: "student",
  submitted_at: "2026-09-10T10:00:00Z",
};

async function open(item?: CorrectionRead) {
  vi.stubGlobal("crypto", webcrypto);
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const close = vi.fn();
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET")
      return Response.json({
        can_check: true,
        masked_value: "J***",
        revision: "record",
        field: "legal_name",
        kind: "legal_name",
        source: "official_document",
        verified_at: "2026-09-10T10:00:00Z",
      });
    writes.push({ path: new URL(req.url).pathname, method: req.method, body: await req.json() });
    return Response.json({});
  });
  const client = new QueryClient();
  const view = (current?: CorrectionRead) => (
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <VerifyRecord
          item={current}
          name="Jana"
          student="student"
          field="legal_name"
          close={close}
        />
      </ConfirmProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(view(item));
  await screen.findByText("J***");
  return { close, writes, update: (next: CorrectionRead) => rerender(view(next)) };
}

const approve = "Schválit opravu";
const button = (name: string) => screen.getByRole("button", { name });

function fill(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /Jméno/i }), { target: { value } });
  fireEvent.click(screen.getByRole("checkbox"));
}

it.each([
  true,
  false,
])("requires fresh confirmation after editing a verified name, request %s", async (hasRequest) => {
  const { writes, close } = await open(hasRequest ? request : undefined);
  const submit = button(hasRequest ? approve : "Uložit ověření");
  expect(submit).toBeDisabled();
  expect(screen.queryByText("Zobrazit návrh žadatele")).toBeNull();
  fill("Jana");
  expect(submit).toBeEnabled();
  fireEvent.change(screen.getByRole("textbox", { name: /Jméno/i }), {
    target: { value: "Jana Malá" },
  });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(submit);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toMatchObject([
    {
      method: hasRequest ? "POST" : "PUT",
      path: hasRequest
        ? "/api/v1/school/correction-requests/request/decision"
        : "/api/v1/school/identity-records/student/legal_name",
      body: {
        expected_revision: hasRequest ? "r1" : "record",
        ...(hasRequest ? { action: "approve", reason: "verified" } : {}),
        verified: {
          source: "official_document",
          valid_until: null,
          data: { kind: "legal_name", value: "Jana Malá" },
        },
      },
    },
  ]);
});

it.each([
  [{ authority_valid: false }, "authority_changed"],
  [{ record_revision: "old" }, "already_correct"],
] as const)("prevents approval for %s", async (diff, reason) => {
  const { writes, close } = await open({ ...request, ...diff });
  expect(screen.queryByText(approve)).toBeNull();
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.click(button("Zamítnout"));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toMatchObject([{ body: { expected_revision: "r1", action: "reject", reason } }]);
});

it("drops a prepared approval if the applicant loses authority during review", async () => {
  const { update, writes } = await open(request);
  fill("Jana Malá");
  expect(button(approve)).toBeEnabled();
  update({ ...request, authority_valid: false });
  expect(screen.getByRole("alert")).toHaveTextContent("Oprávnění žadatele se změnilo");
  expect(screen.queryByRole("button", { name: approve })).toBeNull();
  expect(screen.queryByDisplayValue("Jana Malá")).toBeNull();
  expect(writes).toEqual([]);
});
