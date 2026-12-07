import {
  ButtonLink,
  EmptyState,
  ModuleLayout,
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
              actions={<ButtonLink href={module.navigation.href}>Otevřít</ButtonLink>}
            />
          </Panel>
        ))}
        {!available.length && (
          <EmptyState
            title="Váš účet je připraven"
            action={<ButtonLink href="/app/settings/profile">{t("nav.account")}</ButtonLink>}
          >
            Dostupné školní agendy vám přidělí správce školy. Vlastní účet najdete v nastavení.
          </EmptyState>
        )}
      </div>
    </ModuleLayout>
  );
}
