import { i18n } from "../i18n/runtime";

export function requireValue<T>(value: T | null | undefined): T {
  if (value == null) {
    throw Object.assign(new Error(i18n.t("command.inputsMissing")), { status: 409 });
  }
  return value;
}
