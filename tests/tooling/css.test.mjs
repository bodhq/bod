import assert from "node:assert/strict";
import { test } from "node:test";

import stylelint from "stylelint";

import { auditCss } from "../../scripts/lint/css-audit.mjs";
import { checkMailStyles } from "../../scripts/lint/mail.mjs";

test("email overrides require a matching media query and inline fallback on every target", () => {
  const mail = (css) => `<style>${css}</style><p style="padding:16px">A</p><p>B</p>`;
  const small = (rule) => `@media (max-width: 480px) { ${rule} }`;
  const padding = "padding:12px !important";
  checkMailStyles(mail(small(`p:first-child { ${padding} }`)));
  for (const css of [
    `p:first-child { ${padding} }`,
    small(`p { ${padding} }`),
    small(`aside { ${padding} }`),
    small("p:first-child { display:none !important }"),
    small("p:first-child { padding:16px !important }"),
    `@media (prefers-color-scheme: dark) { p:first-child { ${padding} } }`,
  ])
    assert.throws(() => checkMailStyles(mail(css)));
  assert.throws(() => checkMailStyles(`<p style="${padding}">A</p>`));
});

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

test("layout, type and transitions use shared values", async () => {
  const declarations = [
    "margin-inline: -3px",
    "inset: 0 .5px",
    "padding: calc(var(--gap) + 2px)",
    "letter-spacing: -0.5px",
    "font-size: 15px",
    "font-size: 1.1rem",
    "font-weight: 713",
    "font-family: Arial",
    "border: thin solid coral",
    "background-image: linear-gradient(var(--surface), #ffeedd)",
    "line-height: 20px",
    "transition: all var(--duration)",
    "transition: opacity .2s linear",
    "transition-delay: 80ms",
    "text-transform: capitalize",
  ];
  const bad = await inspect(
    declarations.map((value, i) => `.sample-${i} { ${value}; }`).join("\n"),
  );
  assert.deepEqual(
    bad.results[0].warnings.map((w) => w.line).sort((a, b) => a - b),
    declarations.map((_, i) => i + 1),
  );
  const good = await inspect(`
    .sample {
      margin: 0 auto;
      inset: var(--track-inset, 0px);
      font-size: var(--bod-type-body);
      line-height: 1.4;
      transition: opacity var(--bod-motion-fast), display 0s allow-discrete;
    }
  `);
  assert.equal(good.errored, false);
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

test("UI corners must use tokens even in shorthand and logical properties", async () => {
  const code = [
    ".one { border-radius: 0 8px; }",
    ".two { border-start-end-radius: .5rem; }",
    ".three { border-top-left-radius: calc(var(--radius) + 2px); }",
    ".four { border-radius: max(0px, var(--radius) - var(--inset)); }",
    ".five { border-radius: 50%; }",
    ".six { border-radius: inherit; }",
  ].join("\n");
  for (const file of [
    "apps/web/src/app.css",
    "packages/core-web/src/ui/demo.css",
    "modules/demo/web/src/demo.css",
  ]) {
    const result = await inspect(code, file);
    assert.ok(result.errored, file);
    assert.deepEqual(
      result.results[0].warnings.map(({ line }) => line),
      [1, 2, 3],
      file,
    );
  }
  assert.equal((await inspect(code, "packages/core-web/src/ui/styles/tokens.css")).errored, false);
});

test("CSS inventory also reports fixed radii outside the UI lint scope", () => {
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

test("spacing tokens apply to new modules, shared components and app styles", async () => {
  const code = [
    ".one { gap: .75rem; }",
    ".two { padding-inline: 0 1rem; }",
    ".three { margin-block-start: -0.5rem; }",
    ".four { gap: var(--section-gap); padding: 0 var(--menu-inset); }",
  ].join("\n");
  for (const file of [
    "apps/web/src/app.css",
    "packages/core-web/src/ui/demo.css",
    "modules/new/web/src/demo.css",
  ]) {
    const result = await inspect(code, file);
    assert.deepEqual(
      result.results[0].warnings.map(({ line }) => line),
      [1, 2, 3],
      file,
    );
  }
});
