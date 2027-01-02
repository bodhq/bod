import type { Plugin } from "vite";

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { workspace } from "./modules.ts";

// spravce rozbaluje do verejneho adresare jen obsah web.tar.gz
export function projectLicense(): Plugin {
  const license = resolve(workspace, "LICENSE");
  const fileName = "license.txt";
  return {
    name: "bod-project-license",
    apply: "build",
    async buildStart() {
      this.addWatchFile(license);
      this.emitFile({ type: "asset", fileName, source: await readFile(license) });
    },
    transformIndexHtml() {
      return [{ tag: "link", attrs: { rel: "license", href: `/${fileName}` } }];
    },
  };
}
