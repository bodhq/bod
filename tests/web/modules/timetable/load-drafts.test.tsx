import type { ReactNode } from "react";

import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { useTeachingLoadDrafts } from "@modules/timetable/preparation/teaching-loads/hooks/useTeachingLoadDrafts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

const client = new QueryClient();
afterEach(() => {
  cleanup();
  client.clear();
});

function guarded() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it("keeps newer workload edits and protects every plan until the final edit is cleared", async () => {
  const { result, rerender } = renderHook(useTeachingLoadDrafts, {
    initialProps: "autumn",
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ConfirmProvider>{children}</ConfirmProvider>
      </QueryClientProvider>
    ),
  });
  const edit = (value: string, stored = "1") =>
    act(() => result.current.edit("math", "odd", value, stored));
  edit("2");
  await waitFor(() => expect(result.current.count).toBe(1));
  const pending = result.current;
  edit("3", "2");
  act(() => pending.clear(pending.drafts));
  await waitFor(() =>
    expect(result.current.drafts["math:odd"]).toMatchObject({
      original: "1",
      value: "3",
    }),
  );
  rerender("spring");
  expect(result.current.count).toBe(0);
  expect(guarded()).toBe(true);
  edit("4");
  await waitFor(() => expect(result.current.count).toBe(1));
  edit("1");
  await waitFor(() => expect(result.current.count).toBe(0));
  expect(guarded()).toBe(true);
  rerender("autumn");
  expect(result.current.drafts["math:odd"]?.value).toBe("3");
  act(() => result.current.clear(result.current.drafts));
  expect(guarded()).toBe(false);
});
