import { i18n } from "@bod/core";

type ModuleWarning =
  | {
      code: "module_load_failed";
      id: string;
      entry: "definition" | "plugin" | "public";
      timeout: boolean;
    }
  | { code: "module_preload_failed" }
  | { code: "unsupported_extension_version"; id: string; extensionVersion: unknown }
  | { code: "invalid_module_extension"; id: string; key: string }
  | { code: "duplicate_module_extension"; extension: string; providers: string[] };

function identifier(value: string) {
  return typeof value === "string" && /^[a-z][a-z0-9._-]{0,95}$/.test(value) ? value : null;
}

// z ciziho balicku prebirame jen identifikatory, nikdy objekt chyby ani adresu
function details(event: ModuleWarning) {
  switch (event.code) {
    case "module_load_failed":
      return { id: identifier(event.id), entry: event.entry, timeout: event.timeout };
    case "module_preload_failed":
      return {};
    case "unsupported_extension_version":
      return {
        id: identifier(event.id),
        extensionVersion: Number.isSafeInteger(event.extensionVersion)
          ? event.extensionVersion
          : null,
      };
    case "invalid_module_extension":
      return { id: identifier(event.id), key: identifier(event.key) };
    case "duplicate_module_extension":
      return {
        extension: identifier(event.extension),
        providers: event.providers.map(identifier).sort(),
      };
  }
}

export function warnModule(event: ModuleWarning) {
  const key = event.code === "module_load_failed" && event.timeout ? "module_timeout" : event.code;
  console.warn(event.code, i18n.t(`application:diagnostics.${key}`), details(event));
}
