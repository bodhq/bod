import assert from "node:assert/strict";
import { test } from "node:test";

import stylelint from "stylelint";

import { auditCss } from "../../scripts/lint/css-audit.mjs";

function inspect(code, codeFilename = "modules/demo/web/src/demo.css") {
  return stylelint.lint({ code, codeFilename });
}

test("duplicate selectors and redundant values fail lint", async () => {
  const result = await inspect(".one {margin: auto auto;} .one {color: inherit;}");
  assert.ok(result.errored);
  assert.deepEqual(result.results[0].warnings.map((w) => w.rule).sort(), [
    "no-duplicate-selectors",
    "shorthand-property-no-redundant-values",
  ]);
});

test("theme and responsive overrides retain their contexts", async () => {
  const result = await inspect(`
    .one { gap: var(--control-gap); }
    .dark .one {color: var(--ink);}
    @media (width < 30rem) { .one {gap: 0;} }
    @layer utilities { .one {padding: 0;} }
  `);
  assert.equal(result.errored, false);
});

test("literal spacing and colours are blocked outside the palette", async () => {
  const css = ".example {padding: 0 11px; color: #fed; background: rgb(1 2 3);}";
  for (const file of [
    "apps/web/src/app.css",
    "packages/core-web/src/ui/example.css",
    "modules/demo/web/src/demo.css",
  ]) {
    const result = await inspect(css, file);
    assert.equal(result.results[0].warnings.length, 3, file);
    assert.ok(result.errored, file);
  }
  assert.equal((await inspect(css, "packages/core-web/src/ui/styles/tokens.css")).errored, false);
});

test("longhand suggestions are advisory", async () => {
  const result = await inspect(".example {row-gap: 0; column-gap: var(--control-gap);}");
  assert.equal(result.errored, false);
  assert.equal(result.results[0].warnings[0].severity, "warning");
});

const body = "display:flex; color:inherit; width:auto; padding:0; gap:0;";

function audit(second) {
  return auditCss(
    [
      ["a.css", `.one {${body}}`],
      ["b.css", second],
    ],
    ["one two"],
  );
}

test("matching blocks keep both paths and distinguish changed declarations", () => {
  assert.deepEqual(audit(`.two { /* note */ ${body} }`), [
    { kind: "copy", at: "b.css:1", related: "a.css:1" },
  ]);
  assert.equal(audit(`.two {${body} height:auto;}`)[0].kind, "similar");
  assert.ok(
    !audit(`.two {${body.replace("gap:0", "gap:0!important")}}`).some((f) => f.kind === "copy"),
  );
});

test("different layers, conditions, nesting and animation frames are isolated", () => {
  for (const scope of [
    "@layer controls",
    "@media (width < 40rem)",
    "@container (width < 20rem)",
    ".one",
    "@supports (display:grid)",
  ]) {
    assert.deepEqual(audit(`${scope} { .two { ${body} } }`), []);
  }
  assert.deepEqual(audit(`@keyframes pulse { from { ${body} } to { ${body} } }`), []);
});

test("module appearance overrides and missing class references are review candidates", () => {
  const styles = [
    [
      "modules/demo/web/src/demo.css",
      `
    .parent .ui-control:hover { background: var(--ink); }
    .parent .ui-control { min-width: 0; }
    .missing { display: grid; }
    .status-ready { display: block; }
  `,
    ],
  ];
  const findings = auditCss(styles, ['"status-" + state']);
  assert.deepEqual(
    findings.map((f) => f.kind),
    ["primitive", "unreferenced"],
  );
});

test("fixed radii are advisory while token radii and resets pass", () => {
  const styles = [
    [
      "demo.css",
      ".one {border-radius: 0px;} .two {border-radius:var(--radius);} .three {border-radius: 5px;}",
    ],
  ];
  assert.deepEqual(
    auditCss(styles, ["one two three"]).map((f) => f.kind),
    ["radius"],
  );
});
