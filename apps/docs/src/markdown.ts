import type { Root } from "mdast";
import type { Plugin } from "unified";

import path from "node:path";

type SourceLinks = { sourceFile: string; sourceRoot: string };

export const documentationMarkdown: Plugin<[SourceLinks], Root> =
  ({ sourceFile, sourceRoot }) =>
  (tree, file) => {
    if (tree.children[0]?.type === "heading" && tree.children[0].depth === 1) {
      tree.children.shift();
    }
    const source = file.path.replaceAll("\\", "/").split("/docs/content/")[1];
    if (!source) return;
    const visit = (node: Root | Root["children"][number] | { children?: unknown[] }) => {
      if ("url" in node && typeof node.url === "string") {
        const url = node.url;
        if (!/^(?:[a-z]+:|\/|#)/i.test(url)) {
          const [target, fragment] = url.split("#");
          const resolved = path.posix.normalize(
            path.posix.join(path.posix.dirname(source), target),
          );
          const anchor = fragment ? `#${fragment}` : "";
          const repository = resolved.endsWith("/") ? sourceRoot : sourceFile;
          node.url =
            /\.mdx?$/.test(resolved) &&
            !resolved.startsWith("../") &&
            !resolved.endsWith("README.md")
              ? `/${resolved.replace(/\.mdx?$/, "")}/${anchor}`
              : `${repository}/${path.posix.normalize(`docs/content/${resolved}`)}${anchor}`;
        }
      }
      if ("children" in node) for (const child of node.children ?? []) visit(child as Root);
    };
    visit(tree);
  };
