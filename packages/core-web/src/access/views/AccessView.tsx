import { ArrowLeft, KeyRound, ScrollText, Users } from "lucide-react";

import { AccountNavigation } from "../../account/layout/AccountNavigation";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { ModuleLayout } from "../../ui/layout/Page";
import { NavList } from "../../ui/navigation/NavList";
import "../access.css";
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
    return (
      <ModuleLayout title={t("access.title")} navigation={<AccountNavigation />}>
        <ErrorState message={t("access.notAllowed")} />
      </ModuleLayout>
    );
  }
  return (
    <ModuleLayout
      title={t("access.title")}
      navigation={
        <NavList
          orientation="horizontal"
          ariaLabel={t("access.sections")}
          items={[
            {
              title: t("access.backToSettings"),
              href: "/app/settings/profile",
              icon: ArrowLeft,
              isActive: () => false,
            },
            ...visibleSections.map((section) => {
              const query = new URLSearchParams(params.toString());
              query.set("section", section.id);
              query.delete("entity");
              query.delete("record");
              return {
                title: section.title,
                href: `${pathname}?${query}`,
                icon:
                  section.id === "accounts"
                    ? Users
                    : section.id === "roles"
                      ? KeyRound
                      : ScrollText,
                isActive: () => section.id === activeSection,
              };
            }),
          ]}
        />
      }
    >
      {activeSection === "accounts" && canManageUsers && <AccountsPanel model={model} />}

      {activeSection === "roles" && canManageRoles && <RolesPanel model={model} />}

      {activeSection === "audit" && canReadAudit && <AuditPanel model={model} />}
    </ModuleLayout>
  );
}
