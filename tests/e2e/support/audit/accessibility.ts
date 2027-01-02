import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

import AxeBuilder from "@axe-core/playwright";

export const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;

/**
 * Pravidlo 6: Přístupnost a kontrast podle WCAG 2.2 AA (axe-core).
 */
export async function auditAccessibility(page: Page): Promise<RuleAuditResult> {
  const analysis = await new AxeBuilder({ page }).withTags([...wcagTags]).analyze();
  const findings: AuditFinding[] = [];
  const selectors = new Set<string>();

  for (const violation of analysis.violations) {
    for (const node of violation.nodes) {
      const selector = node.target.join(" > ") || "document";
      selectors.add(selector);
      findings.push({
        rule: "accessibility",
        code: violation.id,
        severity: violation.impact === "minor" ? "warning" : "error",
        selector,
        message: `[${violation.impact ?? "unknown"}] ${violation.help}: ${node.failureSummary?.replace(/\s+/g, " ").trim() ?? violation.description}`,
      });
    }
  }

  return {
    rule: "accessibility",
    checked: analysis.passes.length + analysis.violations.length,
    elements:
      selectors.size + analysis.passes.reduce((total, pass) => total + pass.nodes.length, 0),
    findings,
  };
}
