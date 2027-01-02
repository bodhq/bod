import type { Plugin } from "vite";

import { readFileSync } from "node:fs";

import ts from "typescript";

import { moduleNames, webPackage } from "./modules.ts";

// Oprávnění vyplývá pouze z místních zdrojů distribuce. Vstupy nespouštíme
// a do hostitele se nepřibalí implementace ani zdrojový text vzdálených modulů.
export function extensionOwners(entries: Iterable<readonly [string, string]>) {
  const owners = new Map<string, string>();
  for (const [id, source] of entries) {
    const file = ts.createSourceFile(
      "entry.tsx",
      source,
      ts.ScriptTarget.Latest,
      false,
      ts.ScriptKind.TSX,
    );
    const declaration = file.statements.find(ts.isExportAssignment);
    const expression = declaration?.expression;
    const plugin =
      expression && ts.isSatisfiesExpression(expression) ? expression.expression : expression;
    if (!plugin || !ts.isObjectLiteralExpression(plugin))
      throw new Error(`Invalid module entry: ${id}`);
    const fields = plugin.properties.filter(
      (p) =>
        p.name &&
        (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
        p.name.text === "extensions",
    );
    const [field] = fields;
    if (!field) continue;
    if (
      fields.length !== 1 ||
      !ts.isPropertyAssignment(field) ||
      !ts.isObjectLiteralExpression(field.initializer)
    )
      throw new Error(`Expected static extensions in ${id}`);
    for (const item of field.initializer.properties) {
      if (!ts.isPropertyAssignment(item) || !ts.isStringLiteral(item.name))
        throw new Error(`Expected literal extension keys in ${id}`);
      const key = item.name.text;
      if (key === "access.audit-titles") continue;
      if (!/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/.test(key))
        throw new Error(`Invalid extension key in ${id}`);
      if (owners.has(key)) throw new Error(`Duplicate extension ${key}: ${owners.get(key)}, ${id}`);
      owners.set(key, id);
    }
  }
  return Object.fromEntries(owners);
}

export function extensionRegistry(): Plugin {
  const name = "virtual:bod-extension-owners";
  return {
    name: "bod-extension-owners",
    resolveId(id) {
      return id === name ? `\0${name}` : null;
    },
    load(id) {
      if (id !== `\0${name}`) return;
      const entries = moduleNames.map((module) => {
        const file = webPackage(module).pluginEntry;
        this.addWatchFile(file);
        return [module, readFileSync(file, "utf8")] as const;
      });
      return `export default Object.freeze(${JSON.stringify(extensionOwners(entries))});`;
    },
  };
}
