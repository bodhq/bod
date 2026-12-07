import type { UserRead } from "@bod/api-client/types.gen";

import { ButtonLink } from "@bod/core";
export function AccountActions({ account }: { account: UserRead }) {
  return account.roles?.includes("student") ? (
    <ButtonLink
      href={`/app/school?evidence=parent_students&zak=${encodeURIComponent(account.id)}`}
      variant="ghost"
    >
      Rodina a školní zařazení
    </ButtonLink>
  ) : null;
}
