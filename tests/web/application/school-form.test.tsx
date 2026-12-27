import "@application/i18n";
import { requestSchoolForm } from "@application/module-library/api";
import { SchoolForm } from "@application/module-library/components/SchoolForm";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@application/module-library/api", () => ({ requestSchoolForm: vi.fn() }));

it("requires explicit submission, renders plain text and clears a previous result", async () => {
  const target = { module: "library", version: "0.1.0", plan: "a".repeat(64) };
  const outputs = { report: "Report" };
  vi.mocked(requestSchoolForm)
    .mockResolvedValueOnce({
      format: "form.v1",
      inputs: {
        fields: { label: "Fields", type: "identifiers" },
        group: { label: "Group", choices: ["A", "B"] },
      },
      outputs,
    })
    .mockResolvedValueOnce({ outputs, data: { report: ["<b>value</b>"] } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SchoolForm title="Library" target={target} />
    </QueryClientProvider>,
  );
  expect(requestSchoolForm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  const field = await screen.findByRole("textbox");
  fireEvent.change(field, { target: { value: "A B" } });
  expect(requestSchoolForm).toHaveBeenCalledTimes(1);
  const form = field.closest("form");
  if (!form) throw new Error("Missing task form");
  fireEvent.submit(form);
  expect(await screen.findByText("<b>value</b>")).toBeTruthy();
  expect(requestSchoolForm).toHaveBeenLastCalledWith({
    ...target,
    values: { fields: "A B", group: "A" },
  });
  fireEvent.change(field, { target: { value: "C" } });
  expect(screen.queryByText("<b>value</b>")).toBeNull();
});
