import type { Plugin } from "vite";

import { readFile } from "node:fs/promises";

const variants = "cldr-annotations-derived-full/annotationsDerived/cs/annotations.json";
const packedSuffix = ".emoji-variants.js";

type Annotation = { default?: string[]; tts?: string[] };
type Dictionary = { annotationsDerived: { annotations: Record<string, Annotation> } };

// sousedni varianty jednoho emoji casto sdileji desitky stejnych hesel
function packVariants(data: Dictionary) {
  const { annotations, ...metadata } = data.annotationsDerived;
  let previous: string[] = [];
  const entries = Object.entries(annotations).map(([emoji, annotation]) => {
    const tags = annotation.default?.map((word) => {
      const index = previous.indexOf(word);
      return index < 0 ? word : index;
    });
    previous = annotation.default ?? [];
    return [emoji, { ...annotation, default: tags }];
  });

  // cislo odkazuje na slovo v predchozi variante. poradi i opakovani zustanou zachovana
  return `
    const entries = JSON.parse(${JSON.stringify(JSON.stringify(entries))});
    let previous = [];
    for (const [, item] of entries) {
      if (item.default) {
        item.default = item.default.map(tag => typeof tag === "number" ? previous[tag] : tag);
      }
      previous = item.default ?? [];
    }
    export default {annotationsDerived: {
      ...${JSON.stringify(metadata)},
      annotations: Object.fromEntries(entries)
    }};
  `;
}

export function emojiData(): Plugin {
  return {
    name: "bod-emoji-data",
    apply: "build",
    enforce: "pre",
    async resolveId(source, importer) {
      if (source !== variants) return;
      const file = await this.resolve(source, importer, { skipSelf: true });
      if (!file) return;
      // cesta v balicku zustava zachovana kvuli puvodu dat v SBOM
      return `${file.id}${packedSuffix}`;
    },
    async load(id) {
      if (!id.endsWith(packedSuffix)) return;
      const dictionary = id.slice(0, -packedSuffix.length);
      this.addWatchFile(dictionary);
      return packVariants(JSON.parse(await readFile(dictionary, "utf8")));
    },
    transform(code, file) {
      if (!file.endsWith("/emojibase-data/en/data.json")) return;
      // vynechame technicka pole, zachovame vsechny varianty i vyhledavaci hesla
      return JSON.stringify(JSON.parse(code), [
        "emoji",
        "label",
        "group",
        "version",
        "tone",
        "tags",
        "skins",
      ]);
    },
  };
}
