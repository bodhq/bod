import type { MediaPreview } from "@bod/api-client";

import { apiClient } from "@core/api/client";
import { AttachmentPreview, LocalAttachment } from "@core/media/components/AttachmentPreview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const path = "/api/v1/media/files/photo";
const image: MediaPreview = {
  id: "photo",
  filename: "Výlet.png",
  content_type: "image/png",
  inline_url: path + "/inline",
  kind: "inline",
};
const unavailable = "Náhled tohoto souboru není dostupný";

afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

function openFile(file: Partial<MediaPreview> = {}) {
  const close = vi.fn();
  const open = vi.fn();
  const select = vi.fn();
  const client = new QueryClient();
  const preview = { ...image, ...file };
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) =>
    new URL(req.url).pathname === path + "/preview"
      ? Response.json(preview)
      : new Response(null, { status: 404 }),
  );
  render(
    <QueryClientProvider client={client}>
      <AttachmentPreview
        id="photo"
        name={preview.filename}
        onClose={close}
        sourceAction={{ label: "Přejít na úkol", open }}
        sourceLabel="Domácí úkol"
        gallery={{ index: 1, count: 3, select }}
        attachment={{
          id: "item",
          file_id: "photo",
          filename: preview.filename,
          content_type: preview.content_type,
          created_at: "2026-09-10T09:00:00Z",
          size_bytes: 4096,
          source_type: "assignments",
          source_id: "task",
        }}
      />
    </QueryClientProvider>,
  );
  return { close, open, select };
}

it("shows dimensions, downloads from the file endpoint and closes before returning to the source", async () => {
  const { close, open } = openFile();
  const img = await screen.findByRole("img", { name: image.filename });
  expect(img).toHaveAttribute("src", path + "/inline");
  Object.defineProperties(img, { naturalWidth: { value: 640 }, naturalHeight: { value: 480 } });
  fireEvent.load(img);
  fireEvent.click(screen.getByRole("button", { name: "Podrobnosti souboru" }));
  expect(screen.getByText("640 × 480 px")).toBeVisible();
  expect(screen.getByText("Domácí úkol")).toBeVisible();
  const link = screen.getByRole("link", { name: /Výlet.png/ });
  expect(link).toHaveAttribute("href", path);
  expect(link).toHaveAttribute("download");
  fireEvent.click(screen.getByRole("button", { name: "Přejít na úkol" }));
  expect(close).toHaveBeenCalledBefore(open);
});

it.each([
  { id: "other" },
  { inline_url: path + "/download" },
  { content_type: "application/zip" },
])("does not embed a mismatched preview %j", async (file) => {
  openFile(file);
  await screen.findByText(unavailable);
  expect(screen.queryByRole("img")).toBeNull();
});

it("switches between table and source while preserving arrow navigation inside text", async () => {
  const text = "Žák;Body\nEva;18\nPetr;12";
  const { select } = openFile({
    text,
    filename: "Body.csv",
    content_type: "text/csv",
    kind: "text",
    truncated: true,
  });
  const table = await screen.findByRole("table");
  expect(within(table).getByText("Eva")).toBeVisible();
  expect(screen.getByText(/Zobrazená je jen část/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit jako text" }));
  const pre = screen.getByText(/Eva;18/);
  fireEvent.keyDown(pre, { key: "ArrowLeft" });
  const dialog = screen.getByRole("dialog");
  fireEvent.keyDown(dialog, { key: "ArrowRight", shiftKey: true });
  expect(select).not.toHaveBeenCalled();
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(select.mock.calls).toEqual([[0], [2]]);
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit tabulku" }));
  expect(screen.getByRole("table")).toBeVisible();
});

it.each([
  "audio/mpeg",
  "video/mp4",
])("leaves keyboard controls to %s and handles playback failure", async (type) => {
  const { select } = openFile({ content_type: type });
  const player = await screen.findByLabelText(image.filename, { selector: "audio,video" });
  fireEvent.keyDown(player, { key: "ArrowRight" });
  expect(select).not.toHaveBeenCalled();
  fireEvent.error(player);
  expect(screen.getByText(unavailable)).toBeVisible();
});

it.each([
  { kind: "archive", entries: [], label: "Archiv neobsahuje žádné soubory." },
  { kind: "archive", entries: [{ name: "Seznam.txt", size_bytes: 25 }], label: "Seznam.txt" },
  { kind: "download", label: "Tento formát je dostupný jen ke stažení." },
])("renders $label for a non-inline file", async ({ label, ...file }) => {
  openFile({ ...file, filename: "Data.zip", content_type: "application/zip" });
  expect(await screen.findByText(label)).toBeVisible();
});

it("does not create an object URL for an unchecked SVG", () => {
  const create = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
    },
  );
  render(<LocalAttachment file={new File(["<svg/>"], "Logo.svg", { type: "image/svg+xml" })} />);
  fireEvent.click(screen.getByRole("button", { name: /Logo.svg/ }));
  expect(screen.getByText(/Náhled SVG se zobrazí/)).toBeVisible();
  expect(create).not.toHaveBeenCalled();
});
