import { EmptyState } from "@core/ui/feedback/EmptyState";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

afterEach(cleanup);
it("keeps guidance and the recovery action available in an empty workspace", () => {
  const recover = vi.fn();
  render(
    <EmptyState title="Žádné výsledky">
      <p>Změňte výběr třídy.</p>
      <button type="button" onClick={recover}>
        Zrušit výběr
      </button>
    </EmptyState>,
  );
  expect(screen.getByText("Změňte výběr třídy.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Zrušit výběr" }));
  expect(recover).toHaveBeenCalledOnce();
});
