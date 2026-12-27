import type { UserRead } from "@bod/api-client/types.gen";

import { NavigationLink, usePermissions, useTranslation } from "@bod/core";

import { familyHref, personHref } from "../../workspace/school-navigation";

export function AccountActions({ account }: { account: UserRead }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  if (!account.person_id) return null;
  return can("people.manage") ? (
    <NavigationLink href={personHref(account.person_id)}>{t("people.open")}</NavigationLink>
  ) : can("school.manage") && can("users.manage") && account.roles?.includes("student") ? (
    <NavigationLink href={familyHref(account.person_id)}>{t("families.edit")}</NavigationLink>
  ) : null;
}
