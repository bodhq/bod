import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";

import { moduleNames, workspace } from "./modules.ts";

type Fragment = {
  file: string;
  offset: number;
  line: number;
  size: number;
  shape: string;
  exact: string;
};

// Srovnává strom značek a vlastností. Hodnoty výrazů mají různé názvy i u stejného rozložení.
export function inspectSource(file: string, code: string, minimum = 5) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const printer = ts.createPrinter({ removeComments: true });
  const items: Fragment[] = [];
  const nativeFields: string[] = [];
  const shape: string[] = [];
  let count = 0;
  function visit(node: ts.Node) {
    const tag = ts.isJsxElement(node)
      ? node.openingElement
      : ts.isJsxSelfClosingElement(node)
        ? node
        : undefined;
    if (!tag) {
      ts.forEachChild(node, visit);
      return;
    }
    const name = tag.tagName.getText(source);
    if (
      ["input", "select", "textarea"].includes(name) &&
      !file.startsWith("packages/core-web/src/ui/forms/")
    ) {
      nativeFields.push(
        `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} <${name}>`,
      );
    }
    const start = shape.length;
    const before = count++;
    const props = tag.attributes.properties
      .map((p) => (ts.isJsxAttribute(p) ? p.name.getText(source) : "..."))
      .sort();
    shape.push(`${name}(${props.join(",")})`);
    ts.forEachChild(node, visit);
    shape.push("/");
    if (count - before < minimum) return;
    items.push({
      file,
      offset: node.getStart(source),
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      size: count - before,
      shape: shape.slice(start).join(" "),
      exact: printer.printNode(ts.EmitHint.Unspecified, node, source),
    });
  }
  visit(source);
  return { items, nativeFields };
}

export function duplicates(items: Fragment[], key: "shape" | "exact") {
  const buckets = new Map<string, Fragment[]>();
  for (const item of items) {
    const group = buckets.get(item[key]) ?? [];
    group.push(item);
    buckets.set(item[key], group);
  }
  return [...buckets.values()]
    .filter((group) => new Set(group.map((x) => `${x.file}:${x.offset}`)).size > 1)
    .sort((a, b) => (b[0]?.size ?? 0) - (a[0]?.size ?? 0));
}

export function inspectUI() {
  const roots = [
    "apps/web/src",
    "packages/core-web/src",
    ...moduleNames.map((id) => `modules/${id}/web/src`),
  ];
  const items: Fragment[] = [];
  const nativeFields: string[] = [];
  for (const root of roots) {
    const dir = path.join(workspace, root);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" }).sort()) {
      if (!name.endsWith(".tsx")) continue;
      const result = inspectSource(
        path.posix.join(root, name.split(path.sep).join("/")),
        readFileSync(path.join(dir, name), "utf8"),
      );
      items.push(...result.items);
      nativeFields.push(...result.nativeFields);
    }
  }
  return { items, nativeFields };
}

export function locations(group: Fragment[]) {
  return group.map((item) => `${item.file}:${item.line}`).join(" · ");
}

if (import.meta.main) {
  const { items, nativeFields } = inspectUI();
  const copies = duplicates(items, "exact");
  const similar = duplicates(items, "shape");
  console.log(`Přímá pole mimo primitiva · ${nativeFields.length}`);
  for (const field of nativeFields) console.log(field);
  console.log(`Shodná JSX · ${copies.length}`);
  for (const group of copies) console.log(locations(group));
  console.log(`Podobná sestavení k posouzení · ${similar.length}`);
  for (const group of similar) console.log(locations(group));
  if (nativeFields.length || copies.length) process.exitCode = 1;
}
