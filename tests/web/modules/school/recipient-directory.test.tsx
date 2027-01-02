import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/school/i18n";
import { RecipientPicker } from "@modules/school/people/components/RecipientPicker";
import { useRecipientPreview } from "@modules/school/people/hooks/useRecipientDirectory";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function setup(forms: boolean, override = {}, allowed = true) {
  const permissions: string[] = allowed
    ? ["school.manage", forms ? "forms.write" : "communication.use"]
    : ["school.read"];
  useAuthStore.setState({ user: { id: "staff", active_role: "admin", permissions } as User });
  const urls: URL[] = [];
  const onChange = vi.fn();
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    urls.push(url);
    const path = url.pathname;
    if (path.endsWith("/classes"))
      return Response.json([
        { id: "a", name: "1.A" },
        { id: "b", name: "1.B" },
      ]);
    if (path.endsWith("/class-enrollments"))
      return Response.json([
        { id: "1", student_id: "one", class_id: "a" },
        { id: "2", student_id: "two", class_id: "b" },
      ]);
    if (!path.endsWith("/recipient-directory")) return Response.json([]);
    const base = {
      purpose: forms ? "forms" : "communication",
      identity_type: forms ? "person" : "account",
      is_active: true,
    };
    return Response.json([
      { ...base, id: "one", name: "Eva", ...override },
      { ...base, id: "two", name: forms ? "Eva" : "Jan" },
      { ...base, id: "excluded", name: "Adam" },
      { ...base, id: "old", name: "Pavel", is_active: false },
    ]);
  });
  const props = { label: "Příjemci", value: [], excludeIds: ["excluded"], onChange };
  mountWorkspace(
    forms ? (
      <RecipientPicker {...props} purpose="forms" />
    ) : (
      <RecipientPicker {...props} purpose="communication" multiple={false} />
    ),
  );
  return { urls, onChange };
}

it("disambiguates identical names by enrollment and sends the selected person's ID", async () => {
  const { onChange } = setup(true);
  const target = await screen.findByRole("checkbox", { name: /Eva, 1.B/ });
  expect(screen.getByRole("checkbox", { name: /Eva, 1.A/ })).toBeVisible();
  expect(screen.queryByText(/Adam|Pavel/)).toBeNull();
  fireEvent.click(target);
  expect(onChange).toHaveBeenCalledWith(["two"]);
});

it("selects just one communication account", async () => {
  const { urls, onChange } = setup(false);
  await chooseOption(await screen.findByRole("combobox"), "Jan");
  expect(onChange).toHaveBeenCalledWith(["two"]);
  expect(mustExist(urls[0]).searchParams.get("purpose")).toBe("communication");
});

it("does not fetch the directory without the relevant permission", () => {
  expect(setup(true, {}, false).urls).toEqual([]);
  expect(screen.queryByRole("checkbox")).toBeNull();
});

it.each([
  { purpose: "forms" },
  { identity_type: "person" },
])("rejects a mixed directory %#", async (wrong) => {
  setup(false, wrong);
  await screen.findByRole("alert");
  expect(screen.queryByRole("combobox")).toBeNull();
});

function Preview() {
  const page = useRecipientPreview("communication", { kind: "class", id: "a" });
  if (page.isError) return <p role="alert">Chyba</p>;
  return <p>{page.data?.items.map((row) => row.id).join(",")}</p>;
}

it.each([
  "ok",
  "purpose",
  "duplicate",
  "count",
  "truncated",
  "identity",
])("validates the full class recipient preview before returning it (%s)", async (mode) => {
  useAuthStore.setState({
    user: { id: "staff", active_role: "admin", permissions: ["communication.use"] } as User,
  });
  const urls: URL[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    urls.push(url);
    const first = url.searchParams.get("offset") === "0";
    return Response.json({
      purpose: !first && mode === "purpose" ? "forms" : "communication",
      addressable: !first && mode === "count" ? 3 : 2,
      next_offset: first && mode !== "truncated" ? 1 : null,
      items: [
        {
          id: first || mode === "duplicate" ? "a" : "b",
          purpose: "communication",
          identity_type: !first && mode === "identity" ? "person" : "account",
        },
      ],
    });
  });
  mountWorkspace(<Preview />);
  if (mode === "ok") {
    await screen.findByText("a,b");
    expect(urls.map((url) => url.searchParams.get("offset"))).toEqual(["0", "1"]);
    expect(urls.every((url) => url.searchParams.get("class_id") === "a")).toBe(true);
  } else await screen.findByRole("alert");
});
