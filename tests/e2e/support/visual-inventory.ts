import { globSync } from "node:fs";

export const rules = ["spacing", "field-gap", "document-width"] as const;
export const widths = [1440, 390] as const;

export function fixtures(root: string) {
  return globSync(["apps/web/tests/*.tsx", "modules/*/web/tests/*.tsx"], { cwd: root }).sort();
}

type Sample = { checks: number; elements: number; violations: number };

type Measurement = { browser: string; planned: number; scanned: number } & (
  | {
      kind: "visual-scan";
      authenticated: boolean;
      rule: string;
      visited: number;
      discovered: number;
      samples: (Sample & { width: number; state: string; screen: number })[];
    }
  | {
      kind: "visual-specimen";
      source: string;
      width: number;
      samples: (Sample & { rule: string; state: string })[];
    }
);

export function verifyPilot(
  reports: Measurement[],
  sources: string[],
  browsers: readonly string[] = ["chromium", "webkit-ui"],
) {
  const expected = new Set<string>();
  for (const browser of browsers) {
    for (const rule of rules)
      for (const auth of [true, false]) expected.add(JSON.stringify([browser, rule, auth]));
    for (const source of sources)
      for (const width of widths) expected.add(JSON.stringify([browser, source, width]));
  }
  let checks = 0,
    elements = 0;
  for (const report of reports) {
    const { browser, planned, scanned, samples } = report;
    if (!Number.isSafeInteger(planned) || planned < 1 || scanned !== planned)
      throw new Error("Incomplete visual states");
    const states = new Set<string>();
    if (report.kind === "visual-scan") {
      const { rule, authenticated, visited, discovered } = report;
      if (
        !expected.delete(JSON.stringify([browser, rule, authenticated])) ||
        visited !== discovered ||
        !Number.isSafeInteger(visited) ||
        visited < 1 ||
        planned !== (visited + Number(authenticated)) * widths.length
      )
        throw new Error("Unexpected visual scan");
      for (const width of widths) {
        for (let i = 1; i <= visited; i++) states.add(`${width}:page:${i}`);
        if (authenticated) states.add(`${width}:notifications:1`);
      }
      for (const s of report.samples)
        if (!states.delete(`${s.width}:${s.state}:${s.screen}`))
          throw new Error("Unexpected screen sample");
    } else {
      if (!expected.delete(JSON.stringify([browser, report.source, report.width])))
        throw new Error("Unexpected visual fixture");
      for (const rule of rules) {
        states.add(`${rule}:page`);
        for (let i = 1; i < planned; i++) states.add(`${rule}:popup-${i}`);
      }
      for (const s of report.samples)
        if (!states.delete(`${s.rule}:${s.state}`)) throw new Error("Unexpected fixture sample");
    }
    if (states.size) throw new Error("Missing visual samples");
    for (const s of samples) {
      if (
        s.violations !== 0 ||
        !Number.isSafeInteger(s.checks) ||
        s.checks < 0 ||
        !Number.isSafeInteger(s.elements) ||
        s.elements < 0
      )
        throw new Error("Invalid visual measurement");
      checks += s.checks;
      elements += s.elements;
    }
  }
  if (!sources.length || expected.size || !checks) throw new Error("Incomplete visual inventory");
  return { checks, elements };
}
