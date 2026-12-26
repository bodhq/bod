import type { ReactNode } from "react";

import { Blocks, Settings2, ShieldCheck } from "lucide-react";

import { useSettingsNavigation } from "../../account/hooks/useSettingsNavigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useTranslation } from "../../i18n/runtime";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Stack } from "../../ui/layout/Flow";
import { Panel } from "../../ui/layout/Panel";
import { SubNavigation } from "../../ui/navigation/SubNavigation";
import { ConfigurationPanel } from "../components/ConfigurationPanel";
import { DataPolicies } from "../components/DataPolicies";

export default function SystemView({ library }: { library?: ReactNode }) {
  const { t } = useTranslation();
  const can = usePermissions();
  const canManage = can("school.manage") || can("roles.manage");
  const items = [
    ...(canManage
      ? [{ id: "configuration", title: t("system.configuration"), icon: Settings2 }]
      : []),
    ...(can("audit.read") || canManage
      ? [{ id: "policies", title: t("system.policies"), icon: ShieldCheck }]
      : []),
    ...(library && can("school.manage")
      ? [{ id: "modules", title: t("system.modules"), icon: Blocks }]
      : []),
  ];
  const { active: section, items: navigation } = useSettingsNavigation(items, "systemSection", [
    "library",
    "moduleId",
  ]);
  return (
    <Stack>
      <SubNavigation showTitle={false} label={t("system.title")} items={navigation} />
      {section === "configuration" ? (
        <ConfigurationPanel />
      ) : section === "policies" ? (
        <DataPolicies canManage={canManage} />
      ) : section === "modules" ? (
        library
      ) : (
        <Panel>
          <EmptyState title={t("access.notAllowed")} />
        </Panel>
      )}
    </Stack>
  );
}
