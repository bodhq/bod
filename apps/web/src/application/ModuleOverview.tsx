import {
  ButtonLink,
  EmptyState,
  ModuleLayout,
  i18n as moduleI18n,
  navigationTitle,
  Panel,
  PanelHeader,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { useModules } from "./catalog";
import { SchoolSetup } from "./overview/components/SchoolSetup";

export default function ModuleOverview() {
  const { t } = useTranslation();
  const can = usePermissions();
  const modules = useModules();
  const user = useAuthUser();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const available = modules.filter((module) => module.canAccess(can, role));
  return (
    <ModuleLayout title={t("nav.overview")} showTitle>
      <div className="ui-stack">
        <SchoolSetup />
        {available.map((module) => (
          <Panel key={module.id}>
            <PanelHeader
              title={navigationTitle(module.navigation, role === "student" || role === "parent")}
              actions={
                <ButtonLink href={module.navigation.href}>
                  {moduleI18n.t("application:copy.open")}
                </ButtonLink>
              }
            />
          </Panel>
        ))}
        {!available.length && (
          <EmptyState
            title={moduleI18n.t("application:copy.yourAccountIsReady")}
            action={<ButtonLink href="/app/settings/profile">{t("nav.account")}</ButtonLink>}
          >
            {moduleI18n.t("application:copy.aSchoolAdministratorAssignsYourSchoolAgendas")}
          </EmptyState>
        )}
      </div>
    </ModuleLayout>
  );
}
