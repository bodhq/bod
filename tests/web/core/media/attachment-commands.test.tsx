import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import {
  AttachmentButton,
  Attachments,
  RecordAttachments,
} from "@core/media/components/Attachments";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const source = { sourceType: "assignments", sourceId: crypto.randomUUID() };
const item = {
  source_type: source.sourceType,
  source_id: source.sourceId,
  id: crypto.randomUUID(),
  file_id: crypto.randomUUID(),
  filename: "zadání.pdf",
  content_type: "application/pdf",
  created_at: "2026-09-10T09:00:00Z",
  size_bytes: 10,
};
const owner = crypto.randomUUID();

function login(id = owner, write = true) {
  useAuthStore.getState().setSessionUser({
    id,
    permissions: ["profile.self.read", ...(write ? ["profile.self.update"] : [])],
  } as User);
}

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

function server(rows: (typeof item)[] = []) {
  login();
  const upload = vi.fn(() =>
    Response.json({ id: item.file_id, uploaded_by: owner }, { status: 201 }),
  );
  const link = vi.fn(() => Response.json(item));
  const links: Request[] = [];
  const deleted: string[] = [];
  const list = vi.fn(() => Response.json(rows));
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method === "GET") return list();
    if (req.method === "DELETE") {
      deleted.push(path);
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/uploads")) return upload();
    links.push(req.clone());
    return link();
  });
  return { list, links, upload, link, deleted };
}

function pick() {
  const file = new File(["test"], "úkol.pdf", { type: "application/pdf" });
  fireEvent.change(mustExist(document.querySelector('input[type="file"]')), {
    target: { files: [file] },
  });
  return screen.getByRole("button", { name: "Připojit" });
}

it.each([
  "inline",
  "icon",
  "default",
])("opens the %s reader without upload permissions", async (mode) => {
  server();
  login(owner, false);
  mountWorkspace(
    <AttachmentButton
      {...source}
      editable
      iconOnly={mode === "icon"}
      variant={mode === "inline" ? "inline" : "default"}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Přílohy" }));
  expect(await screen.findByText("Žádné přílohy")).toBeVisible();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it.each(["record", "session"])("drops queued files on a %s switch", async (mode) => {
  const { upload } = server();
  const view = mountWorkspace(<Attachments {...source} editable />);
  const submit = pick();
  if (mode === "record") view.rerender(<Attachments {...source} sourceId="other" editable />);
  else act(() => login(crypto.randomUUID()));
  expect(submit).not.toBeInTheDocument();
  expect(upload).not.toHaveBeenCalled();
});

it("retries a lost link response with the same command and no second upload", async () => {
  const { link, links, upload } = server();
  link.mockReturnValueOnce(Response.json({}, { status: 503 }));
  const changed = vi.fn();
  mountWorkspace(<Attachments {...source} editable onChange={changed} />);
  fireEvent.click(pick());
  await waitFor(() => expect(links).toHaveLength(1));
  const retry = await screen.findByRole("button", { name: "Připojit" });
  await waitFor(() => expect(retry).toBeEnabled());
  fireEvent.click(retry);
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(upload).toHaveBeenCalledOnce();
  const body = await mustExist(links[0]).json();
  expect(body).toMatchObject({
    file_id: item.file_id,
    source_id: source.sourceId,
    command_id: expect.any(String),
  });
  expect(await mustExist(links[1]).json()).toEqual(body);
});

it("stops before linking when the account changes during upload", async () => {
  const { upload, links } = server();
  upload.mockImplementationOnce(() => {
    login(crypto.randomUUID());
    return Response.json({ id: item.file_id, uploaded_by: owner }, { status: 201 });
  });
  const changed = vi.fn();
  mountWorkspace(<Attachments {...source} editable onChange={changed} />);
  fireEvent.click(pick());
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  expect(links).toEqual([]);
  expect(changed).not.toHaveBeenCalled();
});

it("protects the last required attachment and removes only a confirmed link", async () => {
  const { deleted } = server([item]);
  const view = mountWorkspace(<Attachments {...source} editable keepLastHint="Povinný soubor" />);
  expect(await screen.findByText("Povinný soubor")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Odebrat přílohu/ })).toBeNull();
  view.rerender(<Attachments {...source} editable />);
  fireEvent.click(screen.getByRole("button", { name: /Odebrat přílohu/ }));
  expect(deleted).toEqual([]);
  fireEvent.click(await screen.findByRole("button", { name: "Odebrat přílohu" }));
  await waitFor(() => expect(deleted).toEqual(["/api/v1/media/links/" + item.id]));
});

it("loads an embedded record only once it intersects the viewport", async () => {
  const { list } = server();
  let intersect!: (entries: { isIntersecting: boolean }[]) => void;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof intersect) {
        intersect = callback;
      }
      disconnect() {}
      observe() {}
    },
  );
  mountWorkspace(<RecordAttachments {...source} expected embedded />);
  act(() => intersect([{ isIntersecting: false }]));
  expect(list).not.toHaveBeenCalled();
  act(() => intersect([{ isIntersecting: true }]));
  expect(await screen.findByText("Žádné přílohy")).toBeVisible();
  expect(list).toHaveBeenCalledOnce();
});
