import postcss from "postcss";

// kontext zahrnuje i vnorene selektory, vrstvy a podminky
function context(rule) {
  const parents = [];
  for (let node = rule.parent; node && node.type !== "root"; node = node.parent) {
    if (node.type === "atrule" && node.name.endsWith("keyframes")) return null;
    parents.push(node.type === "rule" ? node.selector : [node.name, node.params]);
  }
  return JSON.stringify(parents);
}

function copies(blocks, report) {
  const exact = new Map();
  const byDeclaration = new Map();
  for (const block of blocks) {
    const key = JSON.stringify(block.declarations);
    const first = exact.get(key);
    if (first) {
      report("copy", block, first);
      continue;
    }
    exact.set(key, block);
    if (block.declarations.length < 5) continue;
    // porovnavame jen dvojice se spolecnou deklaraci, poradi fallbacku zachovame
    const hits = new Map();
    for (const declaration of new Set(block.declarations)) {
      const bucket = byDeclaration.get(declaration) ?? [];
      for (const other of bucket) hits.set(other, (hits.get(other) ?? 0) + 1);
      bucket.push(block);
      byDeclaration.set(declaration, bucket);
    }
    for (const [other, count] of hits) {
      if (
        count >= 5 &&
        count >= 0.8 * Math.max(block.declarations.length, other.declarations.length)
      ) {
        report("similar", block, other);
      }
    }
  }
}

export function auditCss(styles, sources) {
  const groups = new Map();
  const findings = [];
  const report = (kind, block, other) => findings.push({ kind, at: block.at, related: other?.at });
  const names = new Set();
  const prefixes = new Set();
  for (const source of sources) {
    for (const [word] of source.matchAll(/[a-zA-Z_][\w-]*/g)) {
      names.add(word);
      if (word.endsWith("-")) prefixes.add(word);
    }
  }
  const dynamicPrefixes = [...prefixes];
  for (const [file, text] of styles) {
    const root = postcss.parse(text, { from: file });
    if (/^(apps\/web\/src|modules\/[^/]+\/web\/src|packages\/core-web\/src)\//.test(file)) {
      root.walkDecls(/^(?:column-|row-)?gap$/, (decl) => {
        if (
          !decl.value.includes("clamp(") &&
          /(?:^|\s)var\(--bod-space-(?:3|4|6)\)/.test(decl.value)
        ) {
          report("spacing", { at: `${file}:${decl.source.start.line}` });
        }
      });
    }
    root.walkDecls(/^border(?:-[a-z]+-[a-z]+)?-radius$/, (decl) => {
      if (/^(?:[0-9]*[.])?[0-9]+px\b/.test(decl.value) && parseFloat(decl.value) > 0) {
        report("radius", { at: `${file}:${decl.source.start.line}` });
      }
    });
    root.walkRules((rule) => {
      const scope = context(rule);
      if (scope === null) return;
      const at = `${file}:${rule.source.start.line}`;
      const simple = /^\.([a-zA-Z_][\w-]*)$/.exec(rule.selector)?.[1];
      if (
        simple &&
        !names.has(simple) &&
        !dynamicPrefixes.some((prefix) => simple.startsWith(prefix))
      ) {
        report("unreferenced", { at });
      }
      const nodes = rule.nodes.filter((node) => node.type !== "comment");
      if (
        file.startsWith("modules/") &&
        rule.selectors.some((selector) =>
          /\.ui-(?:button|control|navigation-button|select-control)(?![\w-])[^ >+~]*$/.test(
            selector,
          ),
        ) &&
        nodes.some(
          (node) =>
            node.type === "decl" &&
            /^(?:background(?:-color)?|border-radius|box-shadow|font-size|color)$/.test(node.prop),
        )
      ) {
        report("primitive", { at });
      }
      if (nodes.length < 4 || nodes.some((node) => node.type !== "decl")) return;
      const declarations = nodes.map((d) =>
        JSON.stringify([d.prop, d.value, Boolean(d.important)]),
      );
      const blocks = groups.get(scope) ?? [];
      blocks.push({ at, declarations });
      groups.set(scope, blocks);
    });
  }
  for (const blocks of groups.values()) copies(blocks, report);
  return findings;
}
