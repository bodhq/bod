import type { FormVersionRead, ResponseRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/forms/i18n";
import { ResponseForm } from "@modules/forms/responses/views/ResponseForm";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const date = "2026-09-01T10:00:00Z";
const form: FormVersionRead = {
  id: "version",
  form_id: "trip",
  number: 1,
  title: "Výlet",
  revision: "v1",
  created_at: date,
  published_at: date,
  due_at: "2027-01-30T12:00:00Z",
  status: "published",
  fields: [
    { type: "text", id: "place", label: "Místo", required: true },
    { type: "file", id: "proof", label: "Doklad", required: false, max_files: 2 },
  ],
};
const submitted: ResponseRead = {
  version_id: form.id,
  id: "entry",
  revision: "original",
  responded_by: "student",
  submitted_at: date,
  answers: { place: "Praha" },
};

function open(status = 200, response?: ResponseRead, failUpload = 0) {
  useAuthStore.getState().setSessionUser({ id: "student", permissions: ["forms.respond"] } as User);
  const close = vi.fn();
  const writes: Request[] = [];
  const uploads: Request[] = [];
  let reads = 0;
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/field-rules"))
      return Response.json({ default_max_files: 2, default_text_max_length: { text: 120 } });
    if (path.endsWith("/media/uploads")) {
      uploads.push(req);
      if (uploads.length === failUpload) return Response.json({}, { status: 503 });
      return Response.json({ id: crypto.randomUUID() }, { status: 201 });
    }
    if (req.method === "GET") {
      if (!path.endsWith("/response-draft")) return Response.json([]);
      reads++;
      return Response.json({
        answers: { place: reads === 1 ? "Brno" : "Tábor" },
        revision: "r" + reads,
      });
    }
    writes.push(req.clone());
    if (writes.length === 1 && status !== 200) return Response.json({}, { status });
    return Response.json({ revision: "saved", answers: (await req.json()).answers });
  });
  mountWorkspace(<ResponseForm form={form} response={response} onClose={close} />);
  return { close, writes, uploads };
}

async function edit(source = "Brno") {
  const input = await screen.findByDisplayValue(source);
  fireEvent.change(input, { target: { value: "Plzeň" } });
  return input;
}

async function click(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

const save = "Uložit na později";
const submit = "Odeslat odpovědi";

it("replays the exact draft command after a lost reply and advances its revision", async () => {
  const { writes } = open(503);
  const input = await edit();
  await click(save);
  await screen.findByRole("button", { name: "Ověřit výsledek" });
  expect(input).toBeDisabled();
  expect(screen.getByRole("button", { name: submit })).toBeDisabled();
  await click("Ověřit výsledek");
  await screen.findByText("Rozepsané odpovědi uloženy");
  expect(writes).toHaveLength(2);
  const first = await mustExist(writes[0]).json();
  expect(first).toMatchObject({
    answers: { place: "Plzeň" },
    expected_revision: "r1",
    command_id: expect.any(String),
  });
  expect(await mustExist(writes[1]).json()).toEqual(first);
  fireEvent.change(input, { target: { value: "Cheb" } });
  await click(save);
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(await mustExist(writes[2]).json()).toMatchObject({
    expected_revision: "saved",
    answers: { place: "Cheb" },
  });
});

it("replaces a conflicting draft only after confirmation", async () => {
  const { writes } = open(409);
  await edit();
  const reload = "Načíst uložený koncept";
  await click(save);
  await click(reload);
  expect(screen.getByDisplayValue("Plzeň")).toBeInTheDocument();
  const dialog = screen.getByRole("dialog", { name: "Nahradit rozepsané změny?" });
  fireEvent.click(within(dialog).getByRole("button", { name: reload }));
  await screen.findByDisplayValue("Tábor");
  await edit("Tábor");
  await click(save);
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(await mustExist(writes[1]).json()).toMatchObject({ expected_revision: "r2" });
});

it("corrects a submitted answer against the original revision without creating another response", async () => {
  const { close, writes } = open(200, submitted);
  await edit("Praha");
  expect(screen.queryByRole("button", { name: save })).toBeNull();
  await click("Uložit opravené odpovědi");
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(mustExist(writes[0]).url).toMatch(/versions\/version\/responses\/entry\/change$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    decision: "edit",
    expected_revision: "original",
    answers: { place: "Plzeň" },
  });
});

it("retries only the interrupted upload and submits both file ids once", async () => {
  const { close, writes, uploads } = open(200, undefined, 2);
  await edit();
  const files = ["a.pdf", "b.pdf"].map(
    (name) => new File(["data"], name, { type: "application/pdf" }),
  );
  fireEvent.drop(screen.getByRole("button", { name: /Vybrat soubory/ }), {
    dataTransfer: { files },
  });
  await screen.findByText("b.pdf");
  await click(save);
  await waitFor(() => expect(uploads).toHaveLength(2));
  expect(writes).toHaveLength(0);
  await click(submit);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(uploads.map((req) => req.headers.get("X-Filename"))).toEqual(["a.pdf", "b.pdf", "b.pdf"]);
  const keys = uploads.map((req) => req.headers.get("X-Command-Id"));
  expect(keys[1]).toBeTruthy();
  expect(keys[1]).toBe(keys[2]);
  expect(keys[0]).not.toBe(keys[1]);
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/versions\/version\/responses$/);
  const { answers } = await mustExist(writes[0]).json();
  expect(answers.proof).toHaveLength(2);
  expect(new Set(answers.proof).size).toBe(2);
});

it("discards local answers and loads the new session's draft for the same version", async () => {
  const { writes } = open();
  await edit();
  act(() =>
    useAuthStore
      .getState()
      .setSessionUser({ id: "second", permissions: ["forms.respond"] } as User),
  );
  expect(screen.queryByDisplayValue("Plzeň")).toBeNull();
  await screen.findByDisplayValue("Tábor");
  expect(writes).toHaveLength(0);
});
