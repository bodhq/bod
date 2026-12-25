import type { ReactNode } from "react";

import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { systemQueries } from "../api";
import { useSchoolConfiguration } from "../runtime";

export function SchoolConfigurationProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const canRead = usePermissions()("profile.self.read");
  const query = useQuery({ ...systemQueries.configuration(), enabled: canRead });
  const current = useSchoolConfiguration((state) => state.value);
  useLayoutEffect(() => {
    useSchoolConfiguration.setState({ value: canRead ? (query.data ?? null) : null });
    // uklid stare stranky musi probehnout pred inicializaci nove ze stejne cache
    return () => useSchoolConfiguration.setState({ value: null });
  }, [canRead, query.data]);
  if (!canRead) return children;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data || current?.revision !== query.data.revision) return fallback ?? <LoadingState />;
  return children;
}
