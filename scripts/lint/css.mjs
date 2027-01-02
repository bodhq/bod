import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

import stylelint from "stylelint";

import { auditCss } from "./css-audit.mjs";
import { checkMailStyles } from "./mail.mjs";

checkMailStyles(readFileSync("packages/core-api/bod_core/auth/templates/reset.html", "utf8"));

const files = new Set(
  execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    encoding: "utf8",
  }).split("\0"),
);
const styles = new Map();
const sources = [];
for (const path of files) {
  if (
    !/\.(?:css|[cm]?[jt]sx?|astro|html|mdx)$/.test(path) ||
    !lstatSync(path, { throwIfNoEntry: false })?.isFile()
  )
    continue;
  if (path.endsWith(".css")) styles.set(path, readFileSync(path, "utf8"));
  else if (/^(apps|modules|packages)\/.+\/src\//.test(path))
    sources.push(readFileSync(path, "utf8"));
}

const detailed = process.argv.includes("--report");
const result = await stylelint.lint({ files: [...styles.keys()], formatter: "string" });
if (detailed || result.errored) {
  if (result.report) console.error(result.report);
} else {
  const count = result.results.reduce((total, file) => total + file.warnings.length, 0);
  if (count) console.warn(`Stylelint  ${count} doporučení  pnpm audit:css`);
}
if (result.errored) process.exit(1);

const findings = auditCss(styles, sources);
const labels = {
  copy: "Shodné deklarace",
  similar: "Podobné deklarace",
  spacing: "Pevná mezera v rozložení místo mezery podle hustoty",
  radius: "Pevný poloměr v pixelech",
  primitive: "Vzhled sdíleného prvku v modulu",
  unreferenced: "Třída bez zjevného použití",
};
console.log(`CSS  ${styles.size} souborů`);
for (const [kind, label] of Object.entries(labels)) {
  const rows = findings.filter((row) => row.kind === kind);
  if (!rows.length) continue;
  console.warn(`${label}  ${rows.length}`);
  for (const row of detailed ? rows : rows.slice(0, 2)) {
    console.warn(row.related ? `  ${row.at}  ${row.related}` : `  ${row.at}`);
  }
}
if (!detailed && findings.length) console.warn("Podklady k revizi  pnpm audit:css");
