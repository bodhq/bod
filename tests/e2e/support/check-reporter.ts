import type { FullConfig, FullResult, Reporter, Suite, TestCase } from "@playwright/test/reporter";

import { appendFileSync } from "node:fs";
import { basename } from "node:path";

import catalog from "../../../scripts/quality/messages.json";

const messages = process.env.BOD_LANG === "en" ? catalog.en : catalog.cs;
const limit = 100;

function describeCase(test: TestCase) {
  const { file, line, column } = test.location;
  const name = `${basename(file)}:${line}:${column}  ${test.title}`.replace(/\s+/gu, " ");
  // do konzole nepatri prikazy CI, prihlasovaci udaje ani obsah vyjimek
  if (
    /[\p{Cc}\p{Cf}]|:\/\/|::|##(?:vso)?\[|password|authorization|cookie|secret|bearer\s|(?:token|api[_-]?key)\s*[:=]/iu.test(
      name,
    )
  ) {
    return messages.hidden;
  }
  return name.length > 500 ? `${name.slice(0, 500)} ${messages.shortened}` : name;
}

export default class CheckReporter implements Reporter {
  private tests: TestCase[] = [];
  private errors = 0;

  onBegin(_config: FullConfig, suite: Suite) {
    this.tests = suite.allTests();
    console.error(`${messages["browser.tests"]}  ${messages.started}`);
  }

  onError() {
    this.errors++;
  }

  onEnd(result: FullResult) {
    // outcome zohlednuje ocekavane selhani i vsechny opakovane pokusy
    const counts = { expected: 0, unexpected: 0, skipped: 0, flaky: 0 };
    let shown = 0;
    for (const test of this.tests) {
      const outcome = test.outcome();
      counts[outcome]++;
      if (outcome !== "unexpected" && outcome !== "flaky") continue;
      if (shown >= limit) continue;
      const label = outcome === "flaky" ? messages.flaky : messages.failed;
      console.error(`  ${label}  ${describeCase(test)}`);
      shown++;
    }
    const omitted = counts.unexpected + counts.flaky - shown;
    if (omitted) console.error(messages.omitted.replace("{count}", String(omitted)));
    if (this.errors) console.error(messages.browser_errors.replace("{count}", String(this.errors)));

    const status = {
      passed: messages.succeeded,
      failed: messages.failed,
      interrupted: messages.cancelled,
      timedout: messages.timedout,
    }[result.status];
    const totals = messages.tests
      .replace("{total}", String(this.tests.length))
      .replace("{failed}", String(counts.unexpected))
      .replace("{skipped}", String(counts.skipped));
    const summary = `${messages["browser.tests"]}  ${status}  ${Math.round(result.duration)} ms`;
    const details = `${totals}, ${messages.flaky_count.replace("{count}", String(counts.flaky))}`;
    console.error(`${summary}\n  ${details}`);
    if (result.status !== "passed" || counts.flaky) console.error(messages.browser_details);

    // do souhrnu jde pouze stav a pocty, bez nazvu scenaru nebo skolnich dat
    const file = process.env.GITHUB_STEP_SUMMARY;
    if (file && process.env.GITHUB_ACTIONS === "true") {
      try {
        appendFileSync(file, `- ${summary}. ${details}\n`);
      } catch {
        console.error(messages.summary);
      }
    }
  }
}
