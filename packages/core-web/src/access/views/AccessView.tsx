import { KeyRound, ScrollText, Users } from "lucide-react";

import { useSettingsNavigation } from "../../account/hooks/useSettingsNavigation";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { SubNavigation } from "../../ui/navigation/SubNavigation";
import { AccountsPanel } from "../components/AccountsPanel";
import { AuditPanel } from "../components/AuditPanel";
import { RolesPanel } from "../components/RolesPanel";
import { useAccessManagement } from "../hooks/useAccessManagement";

export default function AccessView() {
  const { t } = useTranslation();
  const model = useAccessManagement();
  useUnsavedChanges(model.roleDirty);
  const { canManageUsers, canManageRoles, canReadAudit, activeSection, visibleSections } = model;
  const { items } = useSettingsNavigation(
    visibleSections.map((section) => ({
      ...section,
      icon: section.id === "accounts" ? Users : section.id === "roles" ? KeyRound : ScrollText,
    })),
    "section",
    ["entity", "record", "account"],
  );
  if (!visibleSections.length) return <ErrorState message={t("access.notAllowed")} />;
  return (
    <>
      <SubNavigation showTitle={false} label={t("access.title")} items={items} />
      {activeSection === "accounts" && canManageUsers && <AccountsPanel model={model} />}

      {activeSection === "roles" && canManageRoles && <RolesPanel model={model} />}

      {activeSection === "audit" && canReadAudit && (
        <AuditPanel key={JSON.stringify(model.auditScope)} model={model} />
      )}
    </>
  );
}
