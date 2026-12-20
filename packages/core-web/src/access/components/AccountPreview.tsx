import type { UserRead } from "@bod/api-client/types.gen";

import { AccountMessageAction } from "../../account/components/AccountMessageAction";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { ProfileCard, ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { DetailList } from "../../ui/layout/Detail";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { Popover } from "../../ui/overlays/Popover";

export function AccountPreview({
  account,
  name,
  roles,
  onRoles,
  busy,
}: {
  account: UserRead;
  name: string;
  roles?: string;
  onRoles?: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const label = t("account.viewProfile", { name });

  return (
    <Popover
      size="profile"
      lazy
      label={label}
      trigger={(props) => (
        <NavigationButton {...props} size="default" aria-description={label} title={label}>
          <ProfilePreview name={name} avatarUrl={account.avatar_url} username={account.username} />
        </NavigationButton>
      )}
    >
      {(close) => (
        <ProfileCard
          name={name}
          username={account.username}
          avatarUrl={account.avatar_url}
          detail={roles || t("access.noRole")}
          actions={
            <>
              {account.is_active && (
                <AccountMessageAction userId={account.id} name={name} onNavigate={close} />
              )}
              {onRoles && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    close();
                    onRoles();
                  }}
                >
                  {t("access.assignRoles")}
                </Button>
              )}
            </>
          }
        >
          <DetailList
            layout="pairs"
            items={[
              {
                key: "status",
                label: t("access.status"),
                value: t(account.is_active ? "access.active" : "access.inactive"),
              },
              {
                key: "created",
                label: t("access.created"),
                value: <DateText value={account.created_at} />,
              },
              ...(account.email
                ? [
                    {
                      key: "email",
                      fullWidth: true,
                      label: t("profile.email"),
                      value: (
                        <a className="ui-link" href={`mailto:${account.email}`}>
                          {account.email}
                        </a>
                      ),
                    },
                  ]
                : []),
              ...(account.phone
                ? [
                    {
                      key: "phone",
                      fullWidth: true,
                      label: t("profile.phone"),
                      value: (
                        <a className="ui-link" href={`tel:${account.phone}`}>
                          {account.phone}
                        </a>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </ProfileCard>
      )}
    </Popover>
  );
}
