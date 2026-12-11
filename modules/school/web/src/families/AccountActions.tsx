import type { UserRead } from "@bod/api-client/types.gen";

import { ButtonLink, useTranslation } from "@bod/core";
export function AccountActions({ account }: { account: UserRead }) {
  const { t } = useTranslation("school");
  return account.roles?.includes("student") ? (
    <ButtonLink
      href={`/app/school?evidence=parent_students&zak=${encodeURIComponent(account.id)}`}
      variant="secondary"
    >
      {t("families.edit")}
    </ButtonLink>
  ) : null;
}
