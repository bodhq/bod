import { PdfPreview, PdfThumbnail } from "@core/media/components/PdfPreview";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const load = vi.hoisted(() => vi.fn());
vi.mock("../../../../packages/core-web/node_modules/pdfjs-dist/build/pdf.mjs", () => ({
  getDocument: load,
  GlobalWorkerOptions: {},
}));

afterEach(() => {
  cleanup();
  load.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function pdf() {
  const destroy = vi.fn();
  const cancel = vi.fn();
  const draw = vi.fn(() => ({ cancel, promise: Promise.resolve() }));
  const getPage = vi.fn(async (page: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 400 * scale, height: 600 * scale }),
    getTextContent: async () => ({ items: [{ str: "List" }, { str: String(page) }] }),
    render: draw,
    cleanup: vi.fn(),
  }));
  load.mockImplementation(() => ({ destroy, promise: Promise.resolve({ numPages: 2, getPage }) }));
  return { destroy, cancel, draw, getPage };
}

it("pages through accessible text, resets zoom and disposes the worker", async () => {
  const task = pdf();
  const error = vi.fn();
  const { unmount } = render(
    <dialog open>
      <PdfPreview src="blob:one" name="Listy" onError={error} />
    </dialog>,
  );
  expect(await screen.findByText("List 1")).toBeInTheDocument();
  expect(screen.getByLabelText("Předchozí stránka")).toBeDisabled();
  const image = screen.getByRole("img") as HTMLCanvasElement;
  expect(image.height).toBe(2600);
  Object.defineProperty(image, "clientWidth", { value: 1800 });
  const drawImage = vi.fn();
  Object.defineProperty(image, "getContext", { value: () => ({ drawImage }) });
  fireEvent.click(screen.getByLabelText("Zvětšit"));
  await waitFor(() => expect(drawImage).toHaveBeenCalledOnce());
  expect(image.width).toBe(2250);
  expect(screen.getByText("List 1")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Další stránka"));
  expect(screen.queryByText("List 1")).toBeNull();
  expect(await screen.findByText("List 2")).toBeInTheDocument();
  expect(image.height).toBe(2600);
  expect(screen.getByLabelText("Další stránka")).toBeDisabled();
  expect(task.cancel).toHaveBeenCalled();
  unmount();
  expect(task.destroy).toHaveBeenCalledOnce();
  expect(error).not.toHaveBeenCalled();
});

it("reports an unreadable page without displaying stale text", async () => {
  const task = pdf();
  task.getPage.mockRejectedValueOnce(new Error("broken"));
  const error = vi.fn();
  render(<PdfPreview src="blob:bad" name="List" onError={error} />);
  await waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(screen.queryByRole("img")).toBeNull();
});

it("loads only visible thumbnails and serializes rendering even after a failure", async () => {
  const task = pdf();
  const first = Promise.withResolvers<void>();
  task.draw.mockReturnValueOnce({ cancel: task.cancel, promise: first.promise });
  const seen: Array<() => void> = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        seen.push(() => callback([{ isIntersecting: true }]));
      }
      observe() {}
      disconnect() {}
    },
  );
  const { container } = render(
    <>
      <PdfThumbnail src="blob:one" />
      <PdfThumbnail src="blob:two" />
    </>,
  );
  expect(load).not.toHaveBeenCalled();
  for (const show of seen) show();
  await waitFor(() => expect(task.draw).toHaveBeenCalledOnce());
  expect(load).toHaveBeenCalledOnce();
  first.reject(new Error("broken page"));
  await waitFor(() => expect(task.destroy).toHaveBeenCalledTimes(2));
  const images = container.querySelectorAll("canvas");
  expect(images[0]).not.toHaveAttribute("data-ready");
  expect(images[1]).toHaveAttribute("data-ready", "true");
  expect(images[1]?.height).toBe(160);
});
