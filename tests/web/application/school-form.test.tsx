import "@application/i18n";
import { checkSummary, decideSummary, requestSchoolForm } from "@application/module-library/api";
import { RecordSummaryCheck } from "@application/module-library/components/RecordSummaryCheck";
import { SchoolForm } from "@application/module-library/components/SchoolForm";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@application/module-library/api", () => ({
  requestSchoolForm: vi.fn(),
  checkSummary: vi.fn(),
  decideSummary: vi.fn(),
}));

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

it("only submits the approved summary on demand and clears a stale result", async () => {
  const scope = {
    duration_minutes: 12,
    izo: "123456789",
    profile: "sample",
    start: "2025-10-01",
    end: "2026-09-30",
    plan: "b".repeat(64),
    approval: "c".repeat(64),
  };
  const target = {
    module: "sample",
    version: "0.1.0",
    plan: scope.plan,
    approval: scope.approval,
  };
  vi.mocked(checkSummary)
    .mockResolvedValueOnce({ status: "overlap" })
    .mockRejectedValueOnce(new Error("revoked"));
  const client = new QueryClient();
  const access = { id: "test-approval", expires_at: new Date(Date.now() + 60000).toISOString() };
  const component = (allowed: boolean) => (
    <QueryClientProvider client={client}>
      <RecordSummaryCheck
        key={String(allowed)}
        title="Test"
        target={target}
        scope={scope}
        session={1}
        access={allowed ? access : null}
      />
    </QueryClientProvider>
  );
  const view = render(component(false));
  fireEvent.click(screen.getByRole("button", { name: /12 min/ }));
  await vi.waitFor(() => expect(decideSummary).toHaveBeenCalledWith({ ...target, revoke: null }));
  view.rerender(component(true));
  expect(checkSummary).not.toHaveBeenCalled();
  expect(screen.getByText(/IZO 123456789/)).toBeTruthy();
  const button = screen.getByRole("button", { name: /Zkontrolovat souhrn|Check summary/ });
  fireEvent.click(button);
  expect((await screen.findByRole("status")).textContent).toMatch(/více částech|multiple sections/);
  expect(checkSummary).toHaveBeenCalledWith({ ...target, access_id: access.id });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("status")?.textContent).toBe("");
  expect(checkSummary).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: /Odvolat přístup|Revoke access/ }));
  await vi.waitFor(() =>
    expect(decideSummary).toHaveBeenCalledWith({ ...target, revoke: access.id }),
  );
});
