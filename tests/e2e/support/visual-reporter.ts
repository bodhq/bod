import type { FullConfig, FullResult, Reporter, Suite } from "@playwright/test/reporter";

import { appendFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { fixtures, verifyPilot } from "./visual-inventory";

// Save only the scanner's numeric samples. Never export page content, errors or session URLs.
export default class VisualReporter implements Reporter {
  private suite!: Suite;
  private directory!: string;

  onBegin(config: FullConfig, suite: Suite) {
    this.suite = suite;
    const [project] = config.projects;
    if (!project) throw new Error("Missing visual test project");
    this.directory = dirname(project.outputDir);
  }

  async onEnd(result: FullResult) {
    const reports = [];
    const browsers = new Map<
      string,
      Record<"planned" | "expected" | "unexpected" | "flaky" | "skipped", number>
    >();
    for (const test of this.suite.allTests()) {
      const browser = test.parent.project()?.name ?? "default";
      const counts = browsers.get(browser) ?? {
        planned: 0,
        expected: 0,
        unexpected: 0,
        flaky: 0,
        skipped: 0,
      };
      counts.planned++;
      counts[test.outcome()]++;
      browsers.set(browser, counts);
      const last = test.results.at(-1);
      for (const attachment of last?.attachments ?? []) {
        if (!attachment.body || !["visual-scan", "visual-specimen"].includes(attachment.name))
          continue;
        reports.push({
          browser,
          kind: attachment.name,
          ...JSON.parse(attachment.body.toString("utf8")),
        });
      }
    }
    const file = join(mkdtempSync(join(this.directory, "visual-")), "report.json");
    const summary = { status: result.status, tests: Object.fromEntries(browsers), reports };
    if (process.env.BOD_REQUIRE_VISUAL_INVENTORY === "1" && result.status === "passed") {
      try {
        for (const counts of browsers.values()) {
          if (counts.expected !== counts.planned) throw new Error("Skipped or flaky pilot test");
        }
        const expectedBrowsers = process.env.BOD_VISUAL_PROJECT
          ? [process.env.BOD_VISUAL_PROJECT]
          : ["chromium", "webkit-ui"];
        const totals = verifyPilot(
          reports,
          fixtures(resolve(__dirname, "../../..")),
          expectedBrowsers,
        );
        const line = `Visual checks: ${totals.checks}, element observations: ${totals.elements}, violations: 0.`;
        console.log(line);
        if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_STEP_SUMMARY)
          appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
      } catch (error) {
        console.error("Pilot visual inventory failed", error instanceof Error ? error.message : "");
        summary.status = "failed";
      }
    }
    writeFileSync(file, JSON.stringify(summary, null, 2), {
      mode: 0o600,
    });
    if (!process.env.CI) console.log("Visual report", file);
    if (summary.status !== result.status) return { status: summary.status };
  }
}
