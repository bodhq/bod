import { apiClient } from "@core/api/client";
import "@modules/school/i18n";
import { MyRecordsView } from "@modules/school/identity/views/MyRecordsView";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>("node:crypto");
const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: base });
});

const nameField = {
  field: "legal_name",
  can_report: true,
  can_propose: true,
  can_check: true,
  masked_value: "J***",
  revision: "field-revision",
  source: "official_document",
};
const request = {
  id: "request",
  field: "legal_name",
  status: "needs_information",
  revision: "request-revision",
  submitted_at: "2026-09-10T12:00:00Z",
};

function open(field = nameField, requests: (typeof request)[] = [], siblings = false) {
  vi.stubGlobal("crypto", webcrypto);
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  const save = vi.fn(async () => Response.json({ id: "request" }));
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname.replace("/api/v1/school/", "");
    if (req.method !== "GET") {
      writes.push({ path, body: await req.json() });
      return save();
    }
    if (path === "my-records")
      return Response.json([
        { id: "a", first_name: "Jana", last_name: "Nová" },
        ...(siblings ? [{ id: "b", first_name: "Eva", last_name: "Nová" }] : []),
      ]);
    if (path.endsWith("correction-requests")) return Response.json(requests);
    if (path === "my-records/b")
      return Response.json([{ ...field, masked_value: "E***", revision: "sibling" }]);
    if (path === "my-records/a") return Response.json([field]);
    throw new Error(path);
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MyRecordsView />
    </QueryClientProvider>,
  );
  return { writes, save, client };
}

const report = "Nahlásit nesrovnalost";
const withdraw = "Stáhnout žádost";
const send = "Odeslat žádost";
const button = (name: string) => screen.getByRole("button", { name });

async function propose() {
  fireEvent.click(await screen.findByText(report));
  fireEvent.click(screen.getByRole("checkbox"));
  return screen.getByRole("textbox");
}

it("allows reporting a restricted record without disclosing or proposing a value", async () => {
  const { writes } = open({ ...nameField, can_check: false, can_propose: false });
  await screen.findByText(/bez zobrazení údaje/);
  expect(screen.queryByText("J***")).toBeNull();
  fireEvent.click(button(report));
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(button(send));
  await screen.findByText("Změna byla uložena.");
  expect(writes).toEqual([
    {
      path: "my-records/a/correction-requests",
      body: {
        command_id: expect.any(String),
        field: "legal_name",
        expected_revision: "field-revision",
      },
    },
  ]);
});

it("validates names and retries a lost response using one command id without caching the proposal", async () => {
  const { writes, save, client } = open();
  save.mockRejectedValueOnce(new Error("offline"));
  const input = await propose();
  for (const value of ["   ", "Jana3"]) {
    fireEvent.change(input, { target: { value } });
    expect(button(send)).toBeDisabled();
  }
  fireEvent.change(input, { target: { value: "Jana Malá" } });
  fireEvent.click(button(send));
  await screen.findByRole("alert");
  expect(input).toHaveValue("Jana Malá");
  fireEvent.click(button(send));
  await screen.findByText("Změna byla uložena.");
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[0]?.body.proposal).toEqual({ kind: "legal_name", value: "Jana Malá" });
  expect(JSON.stringify(client.getQueriesData({}))).not.toContain("Jana Malá");
});

it.each(["withdraw", "supplement"])("uses the request revision for %s", async (action) => {
  const { writes } = open(nameField, [request]);
  fireEvent.click(await screen.findByText(action === "withdraw" ? withdraw : "Doplnit žádost"));
  expect(writes).toEqual([]);
  fireEvent.click(button(action === "withdraw" ? withdraw : "Odeslat doplnění"));
  await screen.findByText("Změna byla uložena.");
  expect(writes).toMatchObject([
    {
      path: "my-correction-requests/request/respond",
      body: { expected_revision: "request-revision", action },
    },
  ]);
  expect(writes[0]?.body).not.toHaveProperty("proposal");
});

it("keeps closed requests in history and permits a fresh report", async () => {
  open(nameField, [{ ...request, status: "approved" }]);
  await screen.findByText("Vyřízené žádosti");
  expect(screen.getByText("Schváleno")).toBeVisible();
  expect(screen.queryByText(withdraw)).toBeNull();
  expect(button(report)).toBeEnabled();
});

it("drops the previous child's draft and switches both the path and revision", async () => {
  const { writes } = open(nameField, [], true);
  const input = await propose();
  fireEvent.change(input, { target: { value: "Jana Malá" } });
  await chooseOption(screen.getByRole("combobox"), "Eva Nová");
  await screen.findByText("E***");
  expect(screen.queryByDisplayValue("Jana Malá")).toBeNull();
  fireEvent.click(button(report));
  fireEvent.click(button(send));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: "my-records/b/correction-requests",
    body: { expected_revision: "sibling" },
  });
  expect(writes[0]?.body).not.toHaveProperty("proposal");
});
