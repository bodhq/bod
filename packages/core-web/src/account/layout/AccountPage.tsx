import type { ReactNode } from "react";

import { ModuleLayout } from "../../ui/layout/Page";
import { AccountNavigation } from "./AccountNavigation";

export function AccountPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ModuleLayout title={title} navigation={<AccountNavigation />}>
      {children}
    </ModuleLayout>
  );
}
