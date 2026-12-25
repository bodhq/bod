import { KeyRound, ScrollText, Users } from "lucide-react";

import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { SubNavigation } from "../../ui/navigation/SubNavigation";
import { AccountsPanel } from "../components/AccountsPanel";
import { AuditPanel } from "../components/AuditPanel";
import { RolesPanel } from "../components/RolesPanel";
import { useAccessManagement } from "../hooks/useAccessManagement";

export default function AccessView() {
  const { t } = useTranslation();
  const model = useAccessManagement();
  const pathname = usePathname();
  const params = useSearchParams();
  useUnsavedChanges(model.roleDirty);
  const { canManageUsers, canManageRoles, canReadAudit, activeSection, visibleSections } = model;
  if (!visibleSections.length) {
    return <ErrorState message={t("access.notAllowed")} />;
  }
  return (
    <>
      <SubNavigation
        label={t("access.title")}
        items={visibleSections.map((section) => {
          const query = new URLSearchParams(params.toString());
          query.set("section", section.id);
          query.delete("entity");
          query.delete("record");
          query.delete("account");
          return {
            title: section.title,
            href: `${pathname}?${query}`,
            icon:
              section.id === "accounts" ? Users : section.id === "roles" ? KeyRound : ScrollText,
            isActive: () => section.id === activeSection,
          };
        })}
      />
      {activeSection === "accounts" && canManageUsers && <AccountsPanel model={model} />}

      {activeSection === "roles" && canManageRoles && <RolesPanel model={model} />}

      {activeSection === "audit" && canReadAudit && (
        <AuditPanel key={JSON.stringify(model.auditScope)} model={model} />
      )}
    </>
  );
}
