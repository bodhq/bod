import type { PermissionRead } from "@bod/api-client/types.gen";

import { useTranslation } from "../../i18n/runtime";

const permissionKeys = {
  "profile.self.read": "access.permissionProfileRead",
  "profile.self.update": "access.permissionProfileUpdate",
  "users.manage": "access.permissionUsersManage",
  "roles.manage": "access.permissionRolesManage",
  "audit.read": "access.permissionAuditRead",
} as const;

export function usePermissionLabel(permissions: PermissionRead[] = []) {
  const { t } = useTranslation();
  const descriptions = new Map(
    permissions.map((permission) => [permission.code, permission.description]),
  );
  return (code: string) =>
    code in permissionKeys
      ? t(permissionKeys[code as keyof typeof permissionKeys])
      : (descriptions.get(code) ?? code);
}
