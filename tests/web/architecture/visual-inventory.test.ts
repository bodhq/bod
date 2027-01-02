import { expect, it } from "vitest";

import { rules, verifyPilot, widths } from "../../e2e/support/visual-inventory";

function inventory() {
  const reports: Parameters<typeof verifyPilot>[0] = [];
  const sample = { elements: 2, checks: 3, violations: 0 };
  for (const browser of ["chromium", "webkit-ui"]) {
    for (const rule of rules)
      for (const authenticated of [true, false]) {
        const samples = widths.flatMap((width) =>
          (authenticated ? ["page", "notifications"] : ["page"]).map((state) => ({
            ...sample,
            width,
            state,
            screen: 1,
          })),
        );
        reports.push({
          browser,
          kind: "visual-scan",
          rule,
          authenticated,
          visited: 1,
          discovered: 1,
          planned: samples.length,
          scanned: samples.length,
          samples,
        });
      }
    for (const width of widths)
      reports.push({
        browser,
        kind: "visual-specimen",
        source: "example",
        width,
        planned: 2,
        scanned: 2,
        samples: rules.flatMap((rule) =>
          ["page", "popup-1"].map((state) => ({ ...sample, rule, state })),
        ),
      });
  }
  return reports;
}

it("counts observations across every rule and browser", () => {
  const reports = inventory();
  const observations = reports.reduce((total, row) => total + row.samples.length, 0);
  expect(verifyPilot(reports, ["example"])).toEqual({
    elements: observations * 2,
    checks: observations * 3,
  });
  expect(() => verifyPilot(reports, ["example", "new"])).toThrow();
  expect(() =>
    verifyPilot(
      reports.filter((row) => row.browser === "chromium"),
      ["example"],
    ),
  ).toThrow();
});

it("rejects incomplete or duplicated results even with unchanged totals", () => {
  for (const report of inventory()) {
    const rows = inventory();
    rows.push(report);
    expect(() => verifyPilot(rows, ["example"])).toThrow();
    report.samples.pop();
    expect(() => verifyPilot([report], ["example"])).toThrow("Missing visual samples");
  }
  const reports = inventory();
  const sample = reports.at(-1)?.samples.at(-1);
  if (!sample) throw new Error("Missing sample");
  sample.violations = 1;
  expect(() => verifyPilot(reports, ["example"])).toThrow("Invalid visual measurement");
});
