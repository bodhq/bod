"use client";

import type { ReactNode } from "react";

import { usePathname, useSearchParams } from "next/navigation";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";
import { ModuleExtensions } from "@/core/modules/Extensions";
import { RecordCatalogProvider } from "@/core/records/catalog";
import { usePermissions } from "@/core/records/hooks";
import "@/core/records/records.css";
import { AppShell } from "@/core/shell/AppShell";
import { HOME_NAVIGATION, navigationTitle } from "@/core/shell/navigation";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ModuleLayout } from "@/core/ui/layout/Page";

import { modules, resources, workflows } from "./catalog";
import { workspaceBreadcrumbs } from "./navigation";

const catalog = { resources, workflows };
export function ModuleProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const user = useAuthUser();
  const can = usePermissions();
  const role = schoolRole(user);
  const navigation = [
    ...HOME_NAVIGATION,
    ...modules.filter((module) => module.canAccess(can, role)).map((module) => module.navigation),
  ];
  const currentModule = modules.find(
    ({ navigation: item }) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  const unavailable = currentModule && !currentModule.canAccess(can, role);
  const breadcrumbs = workspaceBreadcrumbs(
    pathname,
    new URLSearchParams(params.toString()),
    resources,
    can,
    role,
  );
  return (
    <RecordCatalogProvider catalog={catalog}>
      <ModuleExtensions lessonDetail={modules.find((module) => module.lessonDetail)?.lessonDetail}>
        <AppShell navigation={navigation} breadcrumbs={unavailable ? [] : breadcrumbs}>
          {unavailable ? (
            <ModuleLayout
              title={navigationTitle(
                currentModule.navigation,
                role === "student" || role === "parent",
              )}
            >
              <EmptyState title="K této agendě nemáte oprávnění">
                Přístup nastavuje správce školy podle vaší aktivní role.
              </EmptyState>
            </ModuleLayout>
          ) : (
            children
          )}
        </AppShell>
      </ModuleExtensions>
    </RecordCatalogProvider>
  );
}
