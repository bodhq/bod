import { i18n, messageLabel, useTranslation } from "../i18n/runtime";
import { useExtension } from "../modules/extensions";

export function roleLabel(role?: string | null) {
  return role === "admin" ? i18n.t("role.admin") : role || i18n.t("role.none");
}

export function useRoleLabel() {
  useTranslation();
  const names = useExtension("access.role-labels") ?? {};
  return (role?: string | null) => {
    const label = role && Object.hasOwn(names, role) ? names[role] : undefined;
    return label?.translation ? messageLabel(label.translation) : (label?.title ?? roleLabel(role));
  };
}
