import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const workspace = resolve(import.meta.dirname, "../../..");
const modules = resolve(workspace, "modules");

// stejne zdroje pro sestaveni aplikace, sledovani zmen i aliasy ve vitestu
export const moduleNames = readdirSync(modules, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(resolve(modules, entry.name, "module.json")))
  .map((entry) => entry.name)
  .sort();

export function webPackage(id?: string) {
  if (id && (!/^[a-z][a-z0-9_]*$/.test(id) || !moduleNames.includes(id))) {
    throw new Error(`Unknown module: ${id}`);
  }
  const root = id ? resolve(modules, id, "web") : resolve(workspace, "apps/web");
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
    version: string;
    exports?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const entry = pkg.exports?.["."];
  const publicEntry = entry ? resolve(root, entry) : undefined;
  if (id && !publicEntry) throw new Error(`Missing public entry for module: ${id}`);
  const source = publicEntry ? dirname(publicEntry) : resolve(root, "src");
  return { root, source, pkg, publicEntry, pluginEntry: resolve(source, "entry.tsx") };
}
