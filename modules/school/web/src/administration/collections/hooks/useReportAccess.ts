import type { ReportAccessRead } from "@bod/api-client";

import { useAuthStore, usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";

import { reportAccessQuery } from "../queries";

export const ReportAccessContext = createContext<ReportAccessRead | undefined>(undefined);

export function useReportAccess() {
  return useContext(ReportAccessContext);
}

export function useReportAccessQuery() {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  return useQuery({
    ...reportAccessQuery(session),
    enabled:
      can("registry.manage") || can("registry.report.read") || can("registry.profile.approve"),
  });
}
