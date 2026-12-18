import type { FieldDefinition } from "@core/records/types";

import { ReferenceField } from "@core/records/components/ReferenceField";
import { ReferenceOptionsProvider } from "@core/records/scope";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

vi.mock("@core/auth/store", async (original) => ({
  ...(await original<typeof import("@core/auth/store")>()),
  useAuthUser: () => ({ id: "teacher", permissions: [] }),
}));
vi.mock("@core/records/catalog", () => ({
  useRecordCatalog: () => ({ resources: [{ id: "subjects", permission: "school.manage" }] }),
}));

afterEach(cleanup);
const field: FieldDefinition = {
  name: "subject_id",
  label: "Předmět",
  reference: "subjects",
  type: "uuid",
  required: true,
  nullable: false,
};

it("offers named authorized choices without asking the teacher to enter an ID", async () => {
  const change = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReferenceOptionsProvider value={{ subjects: { "math-id": "Matematika" } }}>
        <ReferenceField field={field} value="" onChange={change} />
      </ReferenceOptionsProvider>
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  await chooseOption(screen.getByRole("combobox", { name: "Předmět" }), "Matematika");
  expect(change).toHaveBeenCalledWith("math-id");
});

it("explains missing access and prevents submitting an unavailable required choice", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReferenceField field={field} value="" onChange={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(screen.getByText(/Požádejte správce školy/)).toBeVisible();
  expect(screen.getByRole("combobox")).toBeInvalid();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});
