import type { GradeRead } from "@bod/api-client";

import { PeriodAverage } from "@modules/grading/gradebook/components/PeriodAverage";
import "@modules/grading/i18n";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const average = vi.fn();
vi.mock("@modules/grading/assessments/components/GradeAverage", () => ({
  useGradeAverage: () => average(),
}));
afterEach(cleanup);

function showAverage(value: string | null, isError = false) {
  average.mockReturnValue({ data: isError ? undefined : { average: value }, isError });
  render(
    <PeriodAverage
      grade={{ id: "one" } as GradeRead}
      records={[]}
      student="Ada"
      showPeriod={false}
      disabled={false}
    />,
  );
  return screen.getByRole("button");
}

it("odlišuje průměr od celočíselné známky a zachová jméno pro čtečku", () => {
  const button = showAverage("2");
  expect(button.textContent).toBe("2,00");
  expect(button.getAttribute("aria-description")).toContain("Ada");
});

it("nabídne vysvětlení chybějícího výpočtu bez zobrazení nuly", () => {
  const button = showAverage(null);
  expect(button.querySelector(".sr-only")?.textContent).toBe("Průměr nelze vypočítat");
  expect(button.querySelector("svg")).not.toBeNull();
  expect(button.getAttribute("aria-controls")).toBeTruthy();
});

it("při chybě načtení ponechá viditelný text", () => {
  const button = showAverage(null, true);
  expect(button.querySelector(".sr-only")).toBeNull();
  expect(button.textContent).toBe("Průměr nelze vypočítat");
});
