import type { ReactNode } from "react";

import { ModuleLayout } from "@/core/ui/layout/Page";

import { AccountNavigation } from "./AccountNavigation";

export function AccountPage({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModuleLayout title={title} actions={actions} navigation={<AccountNavigation />}>
      {children}
    </ModuleLayout>
  );
}
