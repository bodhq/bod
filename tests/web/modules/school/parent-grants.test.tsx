import type { User } from "@core/auth/api";

import { zAccessGrantCreate, zRevokeGrant, zStudentAccessWrite } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { addDays, today } from "@core/time/school";
import {
  GrantEditor,
  RevokeGrantForm,
  StudentAccessForm,
} from "@modules/school/families/access/components/AccessForms";
import { FamilyAccessView } from "@modules/school/families/access/views/AccessView";
import "@modules/school/i18n";
import { AuthorityEditor } from "@modules/school/identity/components/AuthorityEditor";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseDate } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const context = { student_id: "student", parent_id: "parent", revision: "r1" };

function server(existing = 0) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET") return Response.json({ ...context, unrevoked_grant_count: existing });
    writes.push(req.clone());
    return Response.json({ ...context, revision: "r2" });
  });
  return writes;
}

it.each([0, 1])("requires a basis and an explicit choice with %i current grants", async (count) => {
  const writes = server(count);
  const close = vi.fn();
  mount(<GrantEditor student="student" parent="parent" parentName="Eva" onClose={close} />);
  const submit = await screen.findByRole("button", { name: "Uložit pověření" });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Listina  " } });
  if (count) {
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Odvolat a nahradit" }));
  }
  fireEvent.click(screen.getByRole("radio", { name: "Čtení a podávání omluvenek" }));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(submit);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/parent-access-grants$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    student_id: "student",
    parent_id: "parent",
    expected_revision: "r1",
    source: "Listina",
    can_read: true,
    can_request_excuse: true,
    adult_consent: true,
    replace_existing: !!count,
    school_year_id: null,
    record_from: null,
    record_to: null,
  });
});

const grant = {
  ...context,
  id: "g1",
  access_from: "2026-09-01",
  access_until: null,
  adult_consent: false,
  can_read: true,
  can_request_excuse: false,
  created_at: "2026-09-01T10:00:00Z",
  created_by: null,
  legacy: false,
  record_from: null,
  record_to: null,
  relationship: "parent",
  revocation_reason: null,
  revoked_at: null,
  revoked_by: null,
  school_year_id: null,
  source: "Evidence",
};

it("requires a reason to revoke a specific reviewed grant", async () => {
  const writes = server();
  mount(<RevokeGrantForm grant={grant} parentName="Eva" onClose={vi.fn()} />);
  const submit = screen.getByRole("button", { name: "Odvolat přístup" });
  const reason = screen.getByRole("textbox");
  fireEvent.change(reason, { target: { value: " " } });
  expect(submit).toBeDisabled();
  fireEvent.change(reason, { target: { value: "  Žádost  " } });
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/parent-access-grants\/g1\/revoke$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    reason: "Žádost",
    expected_revision: "r1",
  });
});

it("never submits the first pupil's verification for the next pupil", async () => {
  const writes = server();
  const editor = (id: string) => (
    <StudentAccessForm context={{ student_id: id, revision: id }} onClose={vi.fn()} />
  );
  const view = mount(editor("a"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Doklad A" } });
  view.rerender(editor("b"));
  expect(screen.getByRole("textbox")).toHaveValue("");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Doklad B" } });
  fireEvent.click(screen.getByRole("radio", { name: "Datum je ověřené" }));
  const submit = screen.getByRole("button", { name: "Uložit ověření" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "Datum není ověřené" }));
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/student-access-contexts\/b$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: "b",
    source: "Doklad B",
    adulthood_on: null,
  });
});

function verify(relationship = "legal_guardian") {
  const writes = server();
  useAuthStore.getState().setSessionUser({
    id: "staff",
    active_role: "admin",
    permissions: ["school.identity.verify"],
  } as User);
  const editor = (id: string) => <AuthorityEditor grant={{ ...grant, id, relationship }} />;
  const view = mount(editor("g1"));
  fireEvent.click(screen.getByRole("button", { name: /Ověřit zastoupení/ }));
  return { writes, view, editor };
}

it.each([
  true,
  false,
])("verifies the chosen identity field with immediate termination=%s", async (ending) => {
  const { writes } = verify(ending ? "authorized_contact" : "legal_guardian");
  const until = ending ? today() : addDays(today(), 1);
  fireEvent.click(screen.getByLabelText(/Povolit návrh/));
  fireEvent.click(screen.getByLabelText(/Ověřil jsem/));
  await chooseDate(screen.getByRole("button", { name: /První den bez platnosti/ }), until);
  const submit = screen.getByRole("button", {
    name: ending ? "Ukončit pověření" : "Uložit ověření",
  });
  expect(submit).toBeDisabled();
  const confirm = screen.getByLabelText(ending ? /Potvrzuji ukončení/ : /Ověřil jsem zákonné/);
  fireEvent.click(confirm);
  fireEvent.click(screen.getByRole("radio", { name: /Úřední jméno/ }));
  expect(submit).toBeDisabled();
  fireEvent.click(confirm);
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/identity-authorities\/g1$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    field: "legal_name",
    valid_until: until,
    can_propose: !ending,
    evidence: ending ? "special_mandate" : "legal_guardianship",
  });
});

it("discards verification when another grant is selected", () => {
  const { view, editor } = verify();
  fireEvent.click(screen.getByLabelText(/Ověřil jsem/));
  view.rerender(editor("g2"));
  expect(screen.queryByLabelText(/Ověřil jsem/)).toBeNull();
});

function accessDialog(studentId = "student") {
  return (
    <FamilyAccessView
      student={{ id: studentId, name: "Jan" }}
      parentIds={["parent", "inactive", "missing"]}
      users={[
        { id: "parent", name: "Eva" },
        { id: "inactive", is_active: false },
      ]}
      onBack={vi.fn()}
    />
  );
}

function accessServer(student_id = "student") {
  const requests: URL[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    requests.push(url);
    if (url.pathname.includes("student-access-contexts"))
      return Response.json({ student_id, source: "Ověření školy", revision: "r1" });
    if (url.pathname.endsWith("/parent-access-grants"))
      return Response.json(
        url.searchParams.has("review_required")
          ? []
          : [
              { ...grant, student_id, review_required: true },
              {
                ...grant,
                student_id,
                id: "old",
                parent_id: "former",
                revoked_at: grant.created_at,
                revocation_reason: "Změna vztahu",
              },
            ],
      );
    return Response.json([]);
  });
  return requests;
}

it("filters grants for the selected pupil and offers revocation only on a live grant", async () => {
  const requests = accessServer();
  mount(accessDialog());
  expect(await screen.findByText("Ověření školy")).toBeVisible();
  expect(await screen.findByText("Změna vztahu")).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Odvolat přístup" })).toHaveLength(1);
  const buttons = screen.getAllByRole("button", { name: "Udělit přístup" });
  expect(buttons.map((b) => b.hasAttribute("disabled"))).toEqual([false, true, true]);
  fireEvent.click(screen.getByRole("checkbox", { name: "Jen pověření ke kontrole" }));
  await waitFor(() =>
    expect(
      requests.some(
        (url) =>
          url.searchParams.get("student_id") === "student" &&
          url.searchParams.get("review_required") === "true",
      ),
    ).toBe(true),
  );
  await waitFor(() => expect(screen.queryByText("Změna vztahu")).toBeNull());
});

it("rejects foreign verification and grant records before displaying their sources", async () => {
  accessServer("someone-else");
  mount(accessDialog());
  await screen.findAllByText("Kontakt není dostupný");
  await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(2));
  expect(screen.queryByText("Ověření školy")).toBeNull();
  expect(screen.queryByText("Evidence")).toBeNull();
});

it.each(["parent", "student"])("rejects a grant editor context for another %s", async (key) => {
  vi.stubGlobal("fetch", async () => Response.json({ ...context, [key + "_id"]: "other" }));
  mount(<GrantEditor student="student" parent="parent" parentName="Eva" onClose={vi.fn()} />);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Uložit pověření" })).toBeNull();
});

it("closes a pending revocation when switching pupils", async () => {
  accessServer();
  const view = mount(accessDialog());
  fireEvent.click(await screen.findByRole("button", { name: "Odvolat přístup" }));
  const reason = await screen.findByRole("textbox");
  fireEvent.change(reason, { target: { value: "Soukromý důvod" } });
  accessServer("second");
  view.rerender(accessDialog("second"));
  await screen.findByText("Ověření školy");
  expect(screen.queryByDisplayValue("Soukromý důvod")).toBeNull();
});

it.each([
  ["grant", zAccessGrantCreate.shape.source, "Uložit pověření"],
  ["revocation", zRevokeGrant.shape.reason, "Odvolat přístup"],
  ["verification", zStudentAccessWrite.shape.source, "Uložit ověření"],
] as const)("applies the API text boundary for %s", async (kind, schema, name) => {
  server();
  const props = { parentName: "Eva", onClose: vi.fn() };
  if (kind === "grant") mount(<GrantEditor {...props} student="student" parent="parent" />);
  else if (kind === "revocation") mount(<RevokeGrantForm {...props} grant={grant} />);
  else mount(<StudentAccessForm context={context} onClose={props.onClose} />);
  const field = await screen.findByRole("textbox");
  const submit = screen.getByRole("button", { name });
  expect(field).toHaveAttribute("maxlength", String(schema.maxLength));
  const value = "ě".repeat(mustExist(schema.maxLength));
  fireEvent.change(field, { target: { value: value + "x" } });
  expect(submit).toBeDisabled();
  fireEvent.change(field, { target: { value } });
  expect(submit).toBeEnabled();
});
