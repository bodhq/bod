import { i18nLoader } from "@astrojs/starlight/loaders";
import { docsSchema, i18nSchema } from "@astrojs/starlight/schema";
import { glob } from "astro/loaders";

import { defineCollection } from "astro:content";

export const collections = {
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
  docs: defineCollection({
    loader: glob({
      base: "../../docs/content",
      pattern: "**/*.{md,mdx}",
    }),
    schema: docsSchema(),
  }),
};
