import type { UserRead } from "@bod/api-client/types.gen";

import { ButtonLink, usePermissions, useTranslation } from "@bod/core";

import { familyHref, personHref } from "../../workspace/school-navigation";
export function AccountActions({ account }: { account: UserRead }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  if (!account.person_id) return null;
  return can("people.manage") ? (
    <ButtonLink href={personHref(account.person_id)} variant="secondary">
      {t("people.open")}
    </ButtonLink>
  ) : can("school.manage") && can("users.manage") && account.roles?.includes("student") ? (
    <ButtonLink href={familyHref(account.person_id)} variant="secondary">
      {t("families.edit")}
    </ButtonLink>
  ) : null;
}
