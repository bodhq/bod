import type { Plugin } from "vite";

export function chunkBudget(id: string | undefined): Plugin {
  return {
    name: "bod-chunk-budget",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const limit = id ? 420_000 : 1_000_000;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        const size = Buffer.byteLength(chunk.code);
        if (size > limit) {
          this.error(
            `${chunk.fileName} má ${size} B a překračuje limit ${limit} B. Zkontrolujte importy a odložené načítání.`,
          );
        }
      }
    },
  };
}
