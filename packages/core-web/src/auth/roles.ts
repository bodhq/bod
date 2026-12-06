import { i18n, useTranslation } from "../i18n/runtime";
import { useExtension } from "../modules/extensions";

export function roleLabel(role?: string | null) {
  return role === "admin" ? i18n.t("role.admin") : role || i18n.t("role.none");
}

export function useRoleLabel() {
  useTranslation();
  const names = useExtension<Record<string, string>>("access.role-labels") ?? {};
  return (role?: string | null) => (role ? (names[role] ?? roleLabel(role)) : roleLabel(role));
}
