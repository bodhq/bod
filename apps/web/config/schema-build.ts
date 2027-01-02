import type { Plugin } from "vite";

// vygenerovane deklarace pouze sestavuji validatory, kazda agenda potrebuje jiny vyber
export function schemaBuild(): Plugin {
  return {
    name: "bod-schema-build",
    apply: "build",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/packages/api-client/src/zod.gen.ts")) return;
      const parts: string[] = [];
      let cursor = 0;
      for (const statement of this.parse(code).body) {
        if (statement.type !== "ExportNamedDeclaration") continue;
        const declaration = statement.declaration;
        if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
        for (const { init } of declaration.declarations) {
          if (init?.type !== "CallExpression") continue;
          parts.push(
            code.slice(cursor, init.start),
            "/* @__PURE__ */ (() => ",
            code.slice(init.start, init.end),
            ")()",
          );
          cursor = init.end;
        }
      }
      return { code: parts.join("") + code.slice(cursor), map: null };
    },
  };
}
