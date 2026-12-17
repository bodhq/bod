import { Settings2, ShieldCheck } from "lucide-react";

import { AccountPage } from "../../account/layout/AccountPage";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Panel, PanelToolbar } from "../../ui/layout/Panel";
import { ViewSwitcher } from "../../ui/navigation/ViewSwitcher";
import { ConfigurationPanel } from "../components/ConfigurationPanel";
import { DataPolicies } from "../components/DataPolicies";

export default function SystemView() {
  const { t } = useTranslation();
  const can = usePermissions();
  const [requested, setSection] = useQueryValue("systemSection", "configuration");
  const items = [
    ...(can("school.manage") || can("roles.manage")
      ? [{ id: "configuration", title: t("system.configuration"), icon: Settings2 }]
      : []),
    ...(can("audit.read") || can("school.manage")
      ? [{ id: "policies", title: t("system.policies"), icon: ShieldCheck }]
      : []),
  ];
  const section = items.find((item) => item.id === requested)?.id ?? items[0]?.id;
  return (
    <AccountPage title={t("system.title")}>
      <div className="ui-stack">
        {!!items.length && (
          <PanelToolbar compact>
            <ViewSwitcher
              label={t("system.title")}
              items={items}
              value={section ?? ""}
              onChange={setSection}
            />
          </PanelToolbar>
        )}
        {section === "configuration" ? (
          <ConfigurationPanel />
        ) : section === "policies" ? (
          <DataPolicies />
        ) : (
          <Panel>
            <EmptyState title={t("access.notAllowed")} />
          </Panel>
        )}
      </div>
    </AccountPage>
  );
}
