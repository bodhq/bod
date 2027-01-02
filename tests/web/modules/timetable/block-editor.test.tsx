import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { CommonTeachingBlocks } from "@modules/timetable/preparation/blocks/views/CommonTeachingBlocks";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { planningResult } from "../../fixtures/planning";
import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function start(count: number, readOnly = false) {
  const commands: unknown[] = [];
  const prepare = vi.fn();
  useAuthStore.setState({
    user: {
      id: "staff",
      active_role: "admin",
      permissions: [
        "school.manage",
        "rooms.manage",
        "timetable.edit",
        "timetable.read",
        "users.manage",
      ],
    } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method !== "GET") {
      commands.push(await req.json());
      return Response.json({});
    }
    const data = planningResult(url);
    if (url.pathname.endsWith("/teaching-assignments") && Array.isArray(data))
      return Response.json(
        Array.from({ length: count }, (_, i) => ({ ...data[0], id: "load-" + i })),
      );
    return Response.json(data ?? []);
  });
  mount(<CommonTeachingBlocks planId="plan" readOnly={readOnly} onPrepare={prepare} />);
  return { commands, prepare };
}

it("returns to preparation for a lone assignment", async () => {
  const { prepare } = start(1);
  await screen.findByText("Minimální počet úvazků je 2.");
  fireEvent.click(screen.getByRole("button", { name: /Úvazky/ }));
  expect(prepare).toHaveBeenCalledWith("teaching");
});

it("requires a name and a pair before saving parallel assignments", async () => {
  const { commands } = start(2);
  fireEvent.click(await screen.findByRole("button", { name: "Přidat souběžnou výuku" }));
  const dialog = within(await screen.findByRole("dialog"));
  const [first, second] = dialog.getAllByRole("checkbox");
  const save = dialog.getByRole<HTMLButtonElement>("button", { name: "Uložit souběh" });
  fireEvent.click(mustExist(first));
  expect(dialog.getByText("Minimální počet úvazků je 2.")).toBeTruthy();
  expect(save.disabled).toBe(true);
  fireEvent.click(mustExist(second));
  expect(dialog.getByText("Doplňte název souběhu.")).toBeTruthy();
  const input = dialog.getByLabelText<HTMLInputElement>("Název souběhu");
  expect(input.maxLength).toBe(100);
  fireEvent.change(input, { target: { value: "Semináře" } });
  fireEvent.click(save);
  await waitFor(() => expect(commands).toHaveLength(1));
  expect(commands[0]).toMatchObject({
    name: "Semináře",
    teaching_assignment_ids: ["load-0", "load-1"],
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the existing week visible without editing actions in read-only mode", async () => {
  start(2, true);
  await screen.findByText("V tomto týdnu není nastavený souběh");
  expect(screen.queryByRole("button", { name: "Přidat souběžnou výuku" })).toBeNull();
});
