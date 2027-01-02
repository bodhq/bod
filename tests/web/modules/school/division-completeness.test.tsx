import { DivisionCompleteness } from "@modules/school/groups/inspection/components/DivisionCompleteness";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

vi.mock("@core/records/hooks/useReferenceNames", () => ({
  useReferenceNames: () => ({ users: { a: "Alena Testová" } }),
}));
vi.mock("@modules/school/groups/inspection/api", () => ({
  groupInspectionQueries: {
    completeness: (division: string) => ({ queryKey: ["division", division], enabled: false }),
  },
}));
afterEach(cleanup);
it("reports affected pupils once across intervals and never prints inaccessible identifiers", () => {
  const client = new QueryClient();
  const issue = {
    group_count: 1,
    missing_student_ids: ["a", "private-id"],
    duplicate_student_ids: ["b"],
    extra_student_ids: [],
  };
  client.setQueryData(["division", "partial"], {
    complete: false,
    issues: [
      { ...issue, valid_from: "2026-09-01", valid_to: "2026-09-03" },
      { ...issue, valid_from: "2026-09-03", valid_to: "2026-09-05" },
    ],
  });
  client.setQueryData(["division", "ready"], { complete: true, issues: [] });
  const view = render(
    <QueryClientProvider client={client}>
      <DivisionCompleteness division="partial" />
    </QueryClientProvider>,
  );
  expect(screen.getAllByText("Alena Testová")).toHaveLength(2);
  expect(screen.getByText("2")).toBeVisible();
  expect(screen.getAllByText("Další jména nejsou dostupná: 1")).toHaveLength(4);
  expect(view.container).not.toHaveTextContent("private-id");
  view.rerender(
    <QueryClientProvider client={client}>
      <DivisionCompleteness summary division="ready" />
    </QueryClientProvider>,
  );
  expect(screen.getByText("Dělení je úplné")).toBeVisible();
  expect(screen.queryByText("Alena Testová")).toBeNull();
});
