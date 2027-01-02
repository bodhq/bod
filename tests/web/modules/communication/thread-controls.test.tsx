import { apiClient } from "@core/api/client";
import { useSwipeReply } from "@modules/communication/messages/hooks/useSwipeReply";
import { useThreadSettings } from "@modules/communication/messages/hooks/useThreadSettings";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function conversation() {
  const reply = vi.fn();
  function Row() {
    return (
      <article {...useSwipeReply(reply)}>
        Text<button type="button">Menu</button>
      </article>
    );
  }
  render(<Row />);
  return { row: screen.getByRole("article"), reply };
}

const point = (clientX: number, clientY = 10) => ({ clientX, clientY });
it.each([
  "edge",
  "menu",
  "vertical",
  "multitouch",
  "cancel",
  "reverse",
  "complete",
])("resolves the swipe without leaking state into the next gesture (%s)", (mode) => {
  const { row, reply } = conversation();
  const target = mode === "menu" ? screen.getByRole("button") : row;
  fireEvent.touchStart(target, { touches: [point(mode === "edge" ? 10 : 40)] });
  fireEvent.touchMove(row, { touches: [point(42)] });
  fireEvent.touchMove(row, { touches: [point(60, mode === "vertical" ? 90 : 10)] });
  fireEvent.touchMove(row, { touches: [point(150)] });
  if (mode === "complete") {
    expect(row.dataset.swipe).toBe("ready");
    expect(row.style.getPropertyValue("--reply-offset")).toBe("48px");
  }
  if (mode === "cancel") fireEvent.touchCancel(row);
  if (mode === "reverse") fireEvent.touchMove(row, { touches: [point(90)] });
  if (mode === "multitouch") fireEvent.touchMove(row, { touches: [point(160), point(170)] });
  fireEvent.touchEnd(row, { touches: [] });
  fireEvent.touchEnd(row, { touches: [] });
  expect(reply).toHaveBeenCalledTimes(mode === "complete" ? 1 : 0);
  expect(row).not.toHaveAttribute("data-swipe");
  expect(row.style.getPropertyValue("--reply-offset")).toBe("");
});

async function thread(conflict = false) {
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const updates: Record<string, unknown>[] = [];
  let revision = 1;
  vi.stubGlobal("fetch", async (request: Request) => {
    const settings = {
      revision: String(revision),
      through_sequence: 4,
      muted: false,
      following: false,
    };
    if (request.method === "GET") return Response.json(settings);
    const body = await request.json();
    updates.push(body);
    revision++;
    if (conflict && revision === 2) return Response.json({}, { status: 409 });
    return Response.json({ ...settings, ...body, revision: String(revision) });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, rerender } = renderHook(
    (through: number) => useThreadSettings("chat", "root", through),
    {
      initialProps: 7,
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.current).toBeDefined());
  return { result, rerender, updates, focus, invalidate };
}

it("advances the read marker only on focus and never moves backwards", async () => {
  const { result, rerender, updates, focus, invalidate } = await thread();
  expect(updates).toEqual([]);
  focus.mockReturnValue(true);
  fireEvent.focus(window);
  await waitFor(() => expect(result.current.current?.through_sequence).toBe(7));
  rerender(5);
  expect(updates).toEqual([
    expect.objectContaining({ expected_revision: "1", through_sequence: 7 }),
  ]);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["communication", "messages", "chat"] });
});

it.each([
  ["muted", false, true],
  ["all", true, false],
  ["default", false, false],
] as const)("refreshes a stale revision before retrying %s alerts", async (mode, following, muted) => {
  const { result, updates, invalidate } = await thread(true);
  act(() => result.current.change(mode));
  await waitFor(() => expect(result.current.error).toBeTruthy());
  await act(async () => {
    await result.current.refresh();
  });
  await waitFor(() => expect(result.current.error).toBeFalsy());
  act(() => result.current.change(mode));
  await waitFor(() => expect(result.current.current?.revision).toBe("3"));
  expect(updates).toMatchObject(
    ["1", "2"].map((expected_revision) => ({ expected_revision, following, muted })),
  );
  expect(invalidate).not.toHaveBeenCalled();
});
