import type { InstitutionRead, OrganizationRead } from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { OrganizationProfile } from "@modules/school/administration/organizations/views/OrganizationProfile";
import "@modules/school/i18n";
import { TeacherQualifications } from "@modules/school/qualifications/views/TeacherQualifications";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const original = apiClient.getConfig().baseUrl;
const organization = {
  id: "org",
  name: "Základní škola",
  founder: "Obec",
  revision: "a".repeat(64),
  red_izo: "123456789",
} as OrganizationRead;
const institution = {
  id: "site",
  organization_id: "org",
  name: "Školní družina",
  kind: "Družina",
  izo: "987654321",
  revision: "b".repeat(64),
  activity_codes: ["ABC"],
} as InstitutionRead;
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});

function setup(canManage = true, altered = {}) {
  const calls: Request[] = [];
  useAuthStore.getState().setSessionUser({
    id: "staff",
    active_role: "admin",
    permissions: canManage ? ["school.manage"] : [],
  } as User);
  const row = {
    teacher_id: "teacher",
    subject_id: "math",
    status: "qualified",
    revision: "c".repeat(64),
    source: "Diplom",
    valid_from: "2026-01-01",
    valid_to: "2026-09-01",
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    calls.push(req.clone());
    if (req.method !== "GET") return Response.json(row);
    return Response.json(
      new URL(req.url).pathname.endsWith("/teacher/math") ? { ...row, ...altered } : [row],
    );
  });
  return calls;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const change = (name: RegExp, value: string) =>
  fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox", { name }), {
    target: { value },
  });

it.each([
  "organization",
  "institution",
  "create",
])("saves only the selected %s with its own revision", async (mode) => {
  const calls = setup();
  mountWorkspace(
    <OrganizationProfile
      organization={organization}
      institution={institution}
      onCreate={vi.fn()}
    />,
  );
  const org = mode === "organization";
  click(
    org
      ? "Upravit organizaci"
      : mode === "create"
        ? "Přidat školu nebo zařízení"
        : "Upravit školu nebo zařízení",
  );
  const save = within(screen.getByRole("dialog")).getByRole("button", { name: /^Uložit/ });
  expect(save).toBeDisabled();
  change(/^Název/, "  Nový název  ");
  if (mode !== "create") change(/^Důvod změny/, "  Oprava  ");
  if (org) change(/^Zřizovatel/, "  Město  ");
  else {
    change(/^Druh školy/, " Klub ");
    for (const [codes, error] of [
      ["ABC\n ABC ", /jen jednou/],
      ["A".repeat(101), /Každý kód může/],
      [Array.from({ length: 101 }, (_, n) => n).join("\n"), /nejvýše 100 kódů/],
    ] as const) {
      change(/^Kódy činností/, codes);
      expect(screen.getByText(error)).toBeVisible();
      expect(save).toBeDisabled();
    }
    change(/^Kódy činností/, " ABC \n\nDEF ");
  }
  const identifier = org ? /^RED_IZO/ : /^IZO/;
  change(identifier, "1234");
  expect(save).toBeDisabled();
  change(identifier, "001234567");
  fireEvent.click(save);
  await waitFor(() => expect(calls).toHaveLength(1));
  const req = mustExist(calls[0]);
  expect(req.method).toBe(mode === "create" ? "POST" : "PATCH");
  expect(new URL(req.url).pathname).toBe(
    "/api/v1/registry/" +
      (org ? "organizations/org" : mode === "create" ? "institutions" : "institutions/site"),
  );
  const body = await req.json();
  expect(body).toMatchObject({
    name: "Nový název",
    command_id: expect.any(String),
    ...(org
      ? { founder: "Město", red_izo: "001234567" }
      : { kind: "Klub", activity_codes: ["ABC", "DEF"], izo: "001234567" }),
    ...(mode === "create"
      ? { organization_id: "org" }
      : {
          expected_revision: org ? organization.revision : institution.revision,
          reason: "Oprava",
        }),
  });
  if (mode === "create") expect(body).not.toHaveProperty("expected_revision");
});

const qualifications = (
  <TeacherQualifications
    teachers={[{ id: "teacher", name: "Eva Malá" }]}
    subjects={[{ id: "math", name: "Matematika" }]}
  />
);

it("does not fetch teacher evidence without management rights", () => {
  const calls = setup(false);
  mountWorkspace(qualifications);
  expect(screen.queryByText("Odbornost učitelů")).toBeNull();
  expect(calls).toEqual([]);
});

it.each([
  {},
  { teacher_id: "other" },
  { subject_id: "other" },
])("checks the teacher and subject before editing (%j)", async (altered) => {
  const calls = setup(true, altered);
  mountWorkspace(qualifications);
  click("Odbornost učitelů");
  const combo = (name: RegExp) => screen.getByRole("combobox", { name });
  await chooseOption(combo(/Učitel/), "Eva Malá");
  await chooseOption(combo(/Předmět/), "Matematika");
  if (Object.keys(altered).length) {
    await screen.findByText(/Evidence se mezitím změnila/);
    expect(screen.queryByText("Upravit")).toBeNull();
    return;
  }
  fireEvent.click(await screen.findByRole("button", { name: "Upravit" }));
  fireEvent.click(screen.getByText("Nesplňuje odbornost"));
  change(/^Zdroj ověření/, " Nový doklad ");
  click("Uložit odbornost");
  const writes = () => calls.filter((req) => req.method !== "GET");
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(mustExist(writes()[0]).url).toMatch(/teacher\/math$/);
  expect(await mustExist(writes()[0]).json()).toMatchObject({
    source: "Nový doklad",
    status: "not_qualified",
    expected_revision: "c".repeat(64),
    valid_from: "2026-01-01",
    valid_to: "2026-09-01",
  });
});

it.each([
  "organization",
  "institution",
])("sends the revision originally opened even after a background refresh of %s", async (mode) => {
  const calls = setup();
  const org = mode === "organization";
  const view = (revision?: string) => (
    <OrganizationProfile
      organization={revision ? { ...organization, revision } : organization}
      institution={revision ? { ...institution, revision } : institution}
      onCreate={vi.fn()}
    />
  );
  const { rerender } = mountWorkspace(view());
  click(org ? "Upravit organizaci" : "Upravit školu nebo zařízení");
  change(/^Název/, "Místní úprava");
  change(/^Důvod změny/, "Přejmenování");
  rerender(view("d".repeat(64)));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Uložit/ }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(await mustExist(calls[0]).json()).toMatchObject({
    name: "Místní úprava",
    expected_revision: org ? organization.revision : institution.revision,
  });
});
