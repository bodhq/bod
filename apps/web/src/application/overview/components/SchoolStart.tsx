import {
  accountPaths,
  ButtonLink,
  ItemTitle,
  NavList,
  Panel,
  PanelHeader,
  usePermissions,
  useTranslation,
} from "@bod/core";
import {
  CalendarDays,
  GraduationCap,
  Languages,
  ScrollText,
  ShieldCheck,
  ShieldUser,
  Users,
} from "lucide-react";

export function SchoolAccess() {
  const { t } = useTranslation("overview");
  return (
    <Panel surface="card" stack="compact">
      <PanelHeader title={t("setup.title")} />
      <ol className="overview-path">
        <li aria-current="step">
          <ShieldUser aria-hidden="true" />
          <div>
            <ItemTitle>{t("setup.accessTitle")}</ItemTitle>
            <p>{t("setup.accessDescription")}</p>
            <ButtonLink variant="primary" href={`${accountPaths.access}?section=roles`}>
              {t("setup.accessAction")}
            </ButtonLink>
          </div>
        </li>
        <li>
          <CalendarDays aria-hidden="true" />
          <div>
            <ItemTitle>{t("setup.year.title")}</ItemTitle>
            <p>{t("setup.yearHint")}</p>
          </div>
        </li>
        <li>
          <GraduationCap aria-hidden="true" />
          <div>
            <ItemTitle>{t("setup.teaching")}</ItemTitle>
            <p>{t("setup.teachingHint")}</p>
          </div>
        </li>
      </ol>
    </Panel>
  );
}

export function SchoolShortcuts() {
  const { t } = useTranslation();
  const { t: overview } = useTranslation("overview");
  const can = usePermissions();
  const title = overview("setup.shortcuts");
  const items = [
    { href: accountPaths.system, title: t("system.configuration"), icon: Languages },
    ...(can("users.manage")
      ? [
          {
            href: `${accountPaths.access}?section=accounts`,
            title: t("access.accounts"),
            icon: Users,
          },
        ]
      : []),
    ...(can("audit.read")
      ? [
          {
            href: `${accountPaths.access}?section=audit`,
            title: t("access.audit"),
            icon: ScrollText,
          },
        ]
      : []),
    { href: accountPaths.security, title: t("nav.security"), icon: ShieldCheck },
  ];
  return (
    <Panel surface="card" stack="compact">
      <PanelHeader title={title} />
      <NavList ariaLabel={title} items={items} />
    </Panel>
  );
}
