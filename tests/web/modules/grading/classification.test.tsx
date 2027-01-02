import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ClassificationView } from "@modules/grading/classification/views/ClassificationView";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { render } from "../../render";

vi.mock("@core/auth/hooks/usePermissions", () => ({
  usePermissions: () => (key: string) =>
    ["grading.write", "grading.classification.decide"].includes(key),
}));
vi.mock("@modules/grading/gradebook/hooks/useGradebook", () => ({
  useGradebook: () => ({ query: { data: [] } }),
  useGradeIdentities: (_: unknown, studentLabel: unknown) => ({ studentLabel }),
}));
vi.mock("@modules/grading/teaching/components/BookCourse", () => ({ BookCourse: () => null }));
vi.mock("@modules/grading/teaching/hooks/useTeachingBook", () => ({
  useTeachingBook: () => ({
    selectedGroup: "a",
    selectedSubject: "m",
    period: { from: "2026-09-01", to: "2027-01-31" },
  }),
}));
vi.mock("@modules/grading/classification/api", () => ({
  classificationQueries: {
    roster: () => ({
      queryKey: ["roster"],
      queryFn: async () => [
        {
          student_id: "1",
          name: "Anna Procházková",
          classification_summary: {
            average: "3.50",
            contributions: [
              { value: "2", weight: "1" },
              { value: "4", weight: "3" },
            ],
          },
        },
        {
          student_id: "2",
          name: "Adam Novák",
          classification_summary: { average: null, contributions: [] },
        },
      ],
    }),
    decisions: () => ({ queryKey: ["decisions"], queryFn: async () => [] }),
    decision: () => ({ queryKey: ["decision"], enabled: false }),
  },
  useDecisionPreview: () => ({ reset: vi.fn() }),
  useClassificationActions: () => ({}),
}));

it("otevře pro neklasifikovaného žáka pouze editor a umožní vyplnit známku", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <ClassificationView />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Průměr 3,50")).toBeVisible();
  expect(screen.getByText("Bez započtených známek")).toBeVisible();
  fireEvent.click(screen.getByText("Anna Procházková"));
  expect(screen.getByText("3,50")).toBeVisible();
  expect(screen.getByText(/2 .váha 1., 4 .váha 3./)).toBeVisible();
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  const grade = screen.getByRole("textbox", { name: /Výsledné hodnocení/ });
  expect(grade).toHaveValue("");
  fireEvent.change(grade, { target: { value: "2" } });
  fireEvent.change(screen.getByRole("textbox", { name: /Odůvodnění hodnocení/ }), {
    target: { value: "Průběžná práce" },
  });
  expect(screen.getByRole("button", { name: "Ověřit hodnocení" })).toBeEnabled();
});
