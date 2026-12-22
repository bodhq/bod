import { readFileSync, writeFileSync } from "node:fs";

// do webu posilame jen podporovane formaty a limity, nikoli cely popis API
const spec = JSON.parse(readFileSync("apps/api/schema/openapi.json", "utf8"));
const content = spec.paths["/api/v1/media/uploads"].post.requestBody.content;
const formats = Object.entries(content).map(([type, { schema }]) => ({
  type,
  extensions: schema["x-extensions"],
  preview: schema["x-preview"],
  source: schema["x-source"],
  limit: schema["x-maxSizeBytes"],
}));
if (
  !formats.length ||
  formats.some(
    (item) =>
      !item.extensions?.length ||
      typeof item.source !== "boolean" ||
      !item.preview ||
      !item.limit ||
      item.limit !== formats[0].limit,
  )
) {
  throw new Error("Missing attachment format metadata in OpenAPI.");
}
const extensions = formats.flatMap((format) => format.extensions);
if (new Set(extensions).size !== extensions.length) {
  throw new Error("Ambiguous attachment extension in OpenAPI.");
}
writeFileSync(
  new URL("./src/media-formats.gen.ts", import.meta.url),
  `export const attachmentFormats = ${JSON.stringify(formats, null, 2)} as const;\n`,
);
