import "@application/i18n";
import { zListPeopleApiV1PeopleGetQuery as people } from "@bod/api-client/zod.gen";
import { usePagedRows } from "@core/api/hooks/usePageSeries";
import { collectPages, maxPageSize } from "@core/api/pagination";
import { LoadMore } from "@core/ui/navigation/LoadMore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

afterEach(() => {
  vi.unstubAllGlobals();
});

type Read = (group: string, offset: number, signal: AbortSignal) => Promise<string[]>;

function directory(read: Read) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const scroll = vi.fn();
  function List({ group }: { group: string }) {
    const list = useRef<HTMLUListElement>(null);
    const { data, continuation } = usePagedRows(
      (offset) => ({
        queryKey: ["directory", group, offset],
        queryFn: ({ signal }) => read(group, offset, signal),
      }),
      2,
    );
    return (
      <>
        <ul ref={list}>
          {data?.map((row) => (
            <li
              key={row}
              ref={(node) => {
                if (node) node.scrollIntoView = scroll;
              }}
            >
              {row}
            </li>
          ))}
        </ul>
        <LoadMore {...continuation} listRef={list} />
      </>
    );
  }
  const view = (group: string) => (
    <QueryClientProvider client={client}>
      <List group={group} />
    </QueryClientProvider>
  );
  const { rerender } = render(view("A"));
  return { switchGroup: () => rerender(view("B")), scroll };
}

const more = () => screen.findByRole("button", { name: "Načíst další" });
const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);

it("keeps the first page on failure and focuses the first new row on keyboard retry", async () => {
  const read = vi
    .fn<Read>()
    .mockResolvedValueOnce(["Adam", "Beáta"])
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(["Cyril"]);
  const { scroll } = directory(read);
  fireEvent.click(await more(), { detail: 1 });
  const retry = await screen.findByRole("button", { name: "Zkusit znovu" });
  expect(rows()).toEqual(["Adam", "Beáta"]);
  retry.focus();
  fireEvent.click(retry, { detail: 0 });
  expect(await screen.findByText("Cyril")).toHaveFocus();
  expect(scroll).toHaveBeenCalledOnce();
  expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 2, 2]);
  expect(screen.queryByRole("button")).toBeNull();
});

it("cancels the old continuation and starts the next group at offset zero", async () => {
  let finish!: (rows: string[]) => void;
  const pending = new Promise<string[]>((resolve) => {
    finish = resolve;
  });
  const read = vi.fn<Read>(async (group, offset) =>
    offset ? pending : [group + "1", group + "2"],
  );
  const { switchGroup } = directory(read);
  const button = await more();
  fireEvent.click(button);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  fireEvent.click(button);
  switchGroup();
  await screen.findByText("B1");
  expect(read.mock.calls[1]?.[2].aborted).toBe(true);
  await act(async () => {
    finish(["A3"]);
    await pending;
  });
  expect(rows()).toEqual(["B1", "B2"]);
  expect(read.mock.calls.map(([group, offset]) => [group, offset])).toEqual([
    ["A", 0],
    ["A", 2],
    ["B", 0],
  ]);
});

it("ignores delayed intersection events after the list changes", async () => {
  const events: Array<() => void> = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        events.push(() => callback([{ isIntersecting: true }]));
      }
      observe() {}
      disconnect() {}
    },
  );
  const read = vi.fn<Read>(async (group, offset) =>
    offset ? [group + "3"] : [group + "1", group + "2"],
  );
  const { switchGroup, scroll } = directory(read);
  await more();
  const old = mustExist(events.at(-1));
  switchGroup();
  await screen.findByText("B1");
  act(() => old());
  expect(read).toHaveBeenCalledTimes(2);
  act(() => mustExist(events.at(-1))());
  await screen.findByText("B3");
  expect(rows()).toEqual(["B1", "B2", "B3"]);
  expect(scroll).not.toHaveBeenCalled();
});

it("collects concurrent batches in offset order and stops at the first short page", async () => {
  let finish!: (rows: number[]) => void;
  const first = new Promise<number[]>((resolve) => {
    finish = resolve;
  });
  const read = vi.fn(async (offset: number) => {
    if (offset > 6) throw new Error("Requested a batch beyond the end of the directory");
    if (!offset) return first;
    return offset === 4 ? [4] : [offset, offset + 1];
  });
  const result = collectPages(read, undefined, { pageSize: 2, batchSize: 2 });
  expect(read.mock.calls).toEqual([
    [0, 2],
    [2, 2],
  ]);
  finish([0, 1]);
  await expect(result).resolves.toEqual([0, 1, 2, 3, 4]);
  expect(read).toHaveBeenCalledTimes(4);
});

it("starts no further batch after cancellation", async () => {
  const controller = new AbortController();
  const read = vi.fn(async () => {
    controller.abort();
    return [1];
  });
  await expect(collectPages(read, controller.signal, { pageSize: 1 })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(read).toHaveBeenCalledOnce();
});

it("advances by the endpoint maximum even when its default is smaller", async () => {
  const limitField = people.shape.limit.unwrap().unwrap();
  const schema = people.extend({ limit: limitField.max(3).optional().default(2) });
  const rows = [1, 2, 3, 4, 5, 6, 7];
  const read = vi.fn(async (offset: number, limit: number) => rows.slice(offset, offset + limit));
  expect(await collectPages(read, undefined, { pageSize: maxPageSize(schema) })).toEqual(rows);
  expect(read.mock.calls).toEqual([
    [0, 3],
    [3, 3],
    [6, 3],
  ]);
  expect(() =>
    maxPageSize(people.extend({ limit: limitField.max(0).optional().default(0) })),
  ).toThrow(RangeError);
});
