import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL as NodeURL } from "node:url";

import { expect, it } from "vitest";

const workspace = fileURLToPath(new NodeURL("../../../", import.meta.url));
const coreRoot = path.join(workspace, "packages/core-web/src");
const moduleRoot = path.join(workspace, "modules");
const source = fileURLToPath(new NodeURL("../../../apps/web/src/", import.meta.url));

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? files(target) : /\.tsx?$/.test(entry.name) ? [target] : [];
  });
}

function imports(file: string): string[] {
  return [
    ...readFileSync(file, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"']+)["']/g),
  ]
    .map((match) => match[1])
    .filter(
      (specifier) =>
        specifier?.startsWith("@/") || specifier?.startsWith("@bod/") || specifier?.startsWith("."),
    )
    .map((specifier) => {
      if (specifier === "@bod/core") return coreRoot;
      if (specifier === "@bod/api-client" || specifier?.startsWith("@bod/api-client/"))
        return path.join(workspace, "packages/api-client");
      if (specifier?.startsWith("@bod/")) return path.join(moduleRoot, specifier.slice(5), "web");
      if (specifier?.startsWith("@/")) return path.resolve(source, specifier.slice(2));
      return path.resolve(path.dirname(file), specifier ?? "");
    });
}

it("keeps application infrastructure independent of feature modules", () => {
  const violations = files(coreRoot).flatMap((file) =>
    imports(file)
      .filter((target) =>
        [moduleRoot, path.join(source, "application")].some((area) =>
          target.startsWith(area + path.sep),
        ),
      )
      .map((target) => `${path.relative(source, file)} → ${path.relative(source, target)}`),
  );
  expect(violations).toEqual([]);
});
it("keeps generic UI independent of auth, networking, preferences and application composition", () => {
  const ui = path.join(coreRoot, "ui") + path.sep;
  const core = coreRoot + path.sep;
  const violations = files(ui).flatMap((file) =>
    imports(file)
      .filter(
        (target) =>
          target.startsWith(core) &&
          !target.startsWith(ui) &&
          target !== path.join(coreRoot, "utils") &&
          // cisty prekladovy runtime patri do ui; preference a ucet resi LanguageProvider
          target !== path.join(coreRoot, "i18n/runtime") &&
          // ciste casove funkce neznaji relaci, sit ani skolni evidenci
          target !== path.join(coreRoot, "time/school"),
      )
      .map((target) => `${path.relative(source, file)} → ${path.relative(source, target)}`),
  );
  expect(violations).toEqual([]);
});

it("keeps school group workflows independent of other feature modules", () => {
  const shared = path.join(moduleRoot, "school/web/src/groups") + path.sep;
  const modules = moduleRoot + path.sep;
  const violations = files(shared).flatMap((file) =>
    imports(file)
      .filter((target) => target.startsWith(modules) && !target.startsWith(shared))
      .map((target) => `${path.relative(source, file)} → ${path.relative(source, target)}`),
  );
  expect(violations).toEqual([]);
});

it("keeps module views out of static registrations", () => {
  const violations: string[] = [];
  for (const id of readdirSync(moduleRoot)) {
    const entry = path.join(moduleRoot, id, "web/src/entry.tsx");
    if (!existsSync(entry)) continue;
    const code = readFileSync(entry, "utf8");
    if (!code.includes("modulePage(") || /from\s+["'][^"']*\/views\/[^"']+["']/.test(code))
      violations.push(id);
  }
  expect(violations).toEqual([]);
});

it("uses semantic colors and shared spacing for screen layouts", () => {
  const violations: string[] = [];
  for (const root of [
    coreRoot,
    source,
    ...readdirSync(moduleRoot).map((id) => path.join(moduleRoot, id, "web/src")),
  ]) {
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      const file = path.join(root, name);
      if (
        !name.endsWith(".css") ||
        file === path.join(coreRoot, "ui/styles/tokens.css") ||
        name.endsWith("permanent-print.css")
      )
        continue;
      const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const bypassesPalette =
        file.startsWith(path.join(coreRoot, "ui", "styles") + path.sep) &&
        /--bod-(?:accents|brand|light|dark)-[\w-]+/.test(css);
      if (bypassesPalette || /:\s*#[\da-f]{3,8}\b|\bgap:\s*[1-9]\d*px\b/i.test(css))
        violations.push(path.relative(workspace, file));
    }
  }
  expect(violations).toEqual([]);
});

it("resolves overview and notification links from navigation contracts", () => {
  const application = path.join(source, "application");
  const targets = [
    ...files(path.join(application, "overview")),
    path.join(application, "notification-presentation.ts"),
  ];
  const hardcoded = targets.filter((file) => /["'`]\/app\//.test(readFileSync(file, "utf8")));
  expect(hardcoded.map((file) => path.relative(workspace, file))).toEqual([]);
});
