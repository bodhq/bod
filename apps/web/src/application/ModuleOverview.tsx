"use client";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";
import { usePermissions } from "@/core/records/hooks";
import { navigationTitle } from "@/core/shell/navigation";
import { ButtonLink } from "@/core/ui/actions/Button";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ModuleLayout } from "@/core/ui/layout/Page";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";

import { modules } from "./catalog";

export default function ModuleOverview() {
  const can = usePermissions();
  const role = schoolRole(useAuthUser());
  const available = modules.filter((module) => module.canAccess(can, role));
  return (
    <ModuleLayout title="Přehled">
      <div className="ui-stack">
        {available.map((module) => (
          <Panel key={module.id}>
            <PanelHeader
              title={navigationTitle(module.navigation, role === "student" || role === "parent")}
              actions={<ButtonLink href={module.navigation.href}>Otevřít</ButtonLink>}
            />
          </Panel>
        ))}
        {!available.length && (
          <EmptyState title="Váš účet je připraven">
            Dostupné školní agendy vám přidělí správce školy. Vlastní účet najdete v nastavení.
          </EmptyState>
        )}
      </div>
    </ModuleLayout>
  );
}
