import type { PreferenceDefault } from "@modules/timetable/planning/preferences/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { PriorityEditor } from "@modules/timetable/planning/preferences/components/PriorityEditor";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { chooseOption, render } from "../../render";
import { first } from "./schedule-fixture";

const baseUrl = apiClient.getConfig().baseUrl;
const version = { id: "00000000-0000-4000-8000-000000000001", status: "draft" };
const gaps = { scope: "both", max_gaps: 2, student_weight: 1 };
const lunch = { window_start: "08:15", window_end: "10:00", duration_minutes: 30, scope: "class" };
const original = {
  id: "saved",
  code: "minimize_gaps",
  weight: 5,
  timetable_version_id: version.id,
  parameters: gaps,
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

function editor({
  code = "minimize_gaps",
  parameters = gaps,
  current,
  latest = [],
  published,
  switchSession,
}: {
  code?: PreferenceDefault["code"];
  parameters?: Record<string, unknown>;
  current?: Record<string, unknown>;
  latest?: Record<string, unknown>[];
  published?: boolean;
  switchSession?: boolean;
} = {}) {
  const close = vi.fn();
  const writes: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET") {
      if (switchSession) useAuthStore.setState((s) => ({ sessionVersion: s.sessionVersion + 1 }));
      return Response.json(latest);
    }
    writes.push(req.clone());
    return Response.json(original);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <PriorityEditor
            code={code}
            definition={{
              code,
              parameters,
              weight: 5,
              enforcement: "preference",
              requires_target: false,
            }}
            version={published ? { ...version, status: "published" } : version}
            current={current}
            slots={[first]}
            teachers={{ t: "Jana" }}
            rooms={{ r: "D201" }}
            classes={{ g: "2.A" }}
            targets={{
              group_id: { g: "2.A" },
              teaching_assignment_id: {},
              subject_id: { s: "Hudba" },
            }}
            onClose={close}
          />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  const submit = () =>
    fireEvent.click(screen.getByRole("button", { name: /Uložit (preferenci|pravidlo)/ }));
  const weight = () => screen.getByRole("spinbutton", { name: /Důležitost/ });
  const modify = () => fireEvent.change(weight(), { target: { value: "7" } });
  const save = async () => {
    submit();
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(writes).toHaveLength(1);
    return mustExist(writes[0]).json();
  };
  return { close, writes, submit, modify, weight, save };
}

it("creates a rule only in the active version and respects the selected audience", async () => {
  const form = editor({ latest: [{ ...original, timetable_version_id: "another" }] });
  fireEvent.click(screen.getByRole("radio", { name: "Učitelé" }));
  fireEvent.change(screen.getByRole("spinbutton", { name: /Cílový počet/ }), {
    target: { value: "0" },
  });
  expect(await form.save()).toMatchObject({
    timetable_version_id: version.id,
    code: original.code,
    parameters: { scope: "teacher", max_gaps: 0 },
  });
  expect(mustExist(form.writes[0]).method).toBe("POST");
});

it("patches the original after normalizing reordered parameters", async () => {
  const form = editor({
    current: original,
    latest: [
      {
        ...original,
        parameters: {
          student_weight: 1,
          max_gaps: 2,
          scope: "both",
        },
      },
    ],
  });
  form.modify();
  expect(await form.save()).toMatchObject({ weight: 7, parameters: gaps });
  expect(mustExist(form.writes[0]).method).toBe("PATCH");
  expect(mustExist(form.writes[0]).url).toMatch(/timetable-preferences\/saved$/);
});

it.each([
  { current: original, latest: [] },
  { current: original, latest: [{ ...original, weight: 9 }] },
  { current: undefined, latest: [original] },
])("rejects a conflicting create, update or deletion ($#)", async (options) => {
  const form = editor(options);
  form.modify();
  form.submit();
  expect(await screen.findByText(/Preference se mezitím změnila/)).toBeVisible();
  expect(form.writes).toEqual([]);
  expect(form.close).not.toHaveBeenCalled();
});

it("recognizes an already applied update without writing again", async () => {
  const form = editor({ current: original, latest: [{ ...original, weight: 7 }] });
  form.modify();
  form.submit();
  await waitFor(() => expect(form.close).toHaveBeenCalledOnce());
  expect(form.writes).toEqual([]);
});

it("stops a write if the account changes during preflight", async () => {
  const sessionVersion = useAuthStore.getState().sessionVersion;
  try {
    const form = editor({ switchSession: true });
    form.submit();
    expect(await screen.findByText(/Přihlášený účet se změnil/)).toBeVisible();
    expect(form.writes).toEqual([]);
  } finally {
    useAuthStore.setState({ sessionVersion });
  }
});

it("keeps a published version read only", () => {
  const form = editor({ current: original, published: true });
  expect(form.weight()).toBeDisabled();
  expect(screen.queryByText("Uložit preferenci")).toBeNull();
});

it("proposes the next free lunch time and rejects an impossible window", async () => {
  const form = editor({ code: "lunch_break", parameters: lunch });
  fireEvent.click(screen.getByText(/Povolit oběd až od 08:45/));
  const duration = screen.getByRole("spinbutton", { name: /Souvislý čas/ });
  fireEvent.change(duration, { target: { value: "90" } });
  expect(screen.getByRole("button", { name: "Uložit pravidlo" })).toBeDisabled();
  fireEvent.change(duration, { target: { value: "45" } });
  expect(await form.save()).toMatchObject({
    parameters: { window_start: "08:45", duration_minutes: 45 },
  });
});

it("preserves a teacher target on reset and rejects duplicate lunch scopes", async () => {
  const form = editor({
    code: "lunch_break",
    parameters: lunch,
    latest: [
      { ...original, code: "lunch_break", parameters: { scope: "teacher", teacher_id: "t" } },
    ],
  });
  fireEvent.click(screen.getByRole("radio", { name: "Učitelé" }));
  await chooseOption(screen.getByRole("combobox"), "Jana");
  fireEvent.click(screen.getByText("Obnovit výchozí hodnoty"));
  form.submit();
  expect(await screen.findByText(/Oběd pro tento rozsah už existuje/)).toBeVisible();
  expect(form.writes).toEqual([]);
});
