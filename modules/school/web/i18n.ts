import { type MessageShape, registerTranslations } from "@bod/core";

const cs = { "navigation.title": "Škola" } as const;
const en = { "navigation.title": "School" } satisfies MessageShape<typeof cs>;

// A module owns its namespace and ships its dictionaries with its own bundle.
declare module "@bod/core" {
  interface TranslationCatalogs {
    school: typeof cs;
  }
}
registerTranslations("school", { cs, en });
