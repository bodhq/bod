import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { Adjustments } from "@modules/grading/academic/components/Adjustments";
import "@modules/grading/i18n";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { grade } from "../../fixtures/teaching";
import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function permissions(manage: boolean) {
  useAuthStore.setState({
    user: {
      id: "staff",
      active_role: "teacher",
      permissions: manage ? ["grading.adjustments.manage", "grading.write"] : ["grading.write"],
    } as User,
  });
}

const teaching = {
  id: "active",
  subject_id: grade.subject_id,
  instructions: "Prodloužit čas",
  valid_from: grade.period_from,
  valid_to: grade.period_to,
};
const managed = {
  ...teaching,
  student_id: grade.student_id,
  revision: "a".repeat(64),
  school_year_id: "year",
  source_reference: "Soukromý podklad",
};

function start() {
  permissions(true);
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({ id: "saved" });
    }
    if (url.pathname.endsWith("/gradebook"))
      return Response.json({ ...grade, school_year_id: "year" });
    if (url.pathname.endsWith("/for-teaching")) return Response.json([teaching]);
    return Response.json([
      managed,
      { ...managed, id: "foreign", student_id: "other", instructions: "Jiný žák" },
      { ...managed, id: "old", school_year_id: "past", instructions: "Loni" },
      { ...managed, id: "other", subject_id: "other", instructions: "Jiný předmět" },
    ]);
  });
  const { rerender } = mount(<Adjustments grade={grade} />);
  return {
    writes,
    switchStudent: () => rerender(<Adjustments grade={{ ...grade, student_id: "new" }} />),
  };
}

async function create() {
  await screen.findByText("Soukromý podklad");
  expect(screen.queryByText("Jiný žák")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Přidat podpůrné pokyny" }));
  fireEvent.change(screen.getByLabelText(/Pokyny pro hodnocení/), {
    target: { value: "  Více času  " },
  });
}

it.each([true, false])("preserves the period boundary and subject scope (all=%s)", async (all) => {
  const { writes } = start();
  await create();
  fireEvent.change(screen.getByLabelText(/Podklad pro stanovení/), {
    target: { value: "  List  " },
  });
  if (all) fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: /^Uložit/ }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    student_id: grade.student_id,
    school_year_id: "year",
    subject_id: all ? null : grade.subject_id,
    valid_from: grade.period_from,
    valid_to: grade.period_to,
    instructions: "Více času",
    source_reference: "List",
  });
});

it("revokes only the matching subject and year with a reason and revision", async () => {
  const { writes } = start();
  fireEvent.click(await screen.findByRole("button", { name: "Odvolat pokyny" }));
  expect(screen.queryByText("Loni")).toBeNull();
  expect(screen.queryByText("Jiný předmět")).toBeNull();
  const dialog = within(screen.getByRole("dialog"));
  const save = dialog.getByRole("button", { name: /^Uložit/ });
  expect(save).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "  Nahrazeno  " } });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/adjustments\/active\/revoke$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    reason: "Nahrazeno",
    expected_revision: managed.revision,
  });
});

it("does not transfer unsaved instructions to another student", async () => {
  const { switchStudent, writes } = start();
  await create();
  switchStudent();
  await screen.findByText("Pro tuto výuku nejsou dostupné podpůrné pokyny");
  expect(screen.queryByText("Soukromý podklad")).toBeNull();
  expect(screen.queryByDisplayValue(/Více času/)).toBeNull();
  expect(writes).toHaveLength(0);
});

it("hides administrative sources and revocation when reduced to teaching access", async () => {
  start();
  fireEvent.click(await screen.findByRole("button", { name: "Odvolat pokyny" }));
  act(() => permissions(false));
  await screen.findByText("Prodloužit čas");
  expect(screen.queryByText("Soukromý podklad")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "Přidat podpůrné pokyny" })).toBeNull();
});
