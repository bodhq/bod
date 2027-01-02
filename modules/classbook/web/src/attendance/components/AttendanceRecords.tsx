import type { ResourceDefinition } from "@bod/core";
import type { ReactNode } from "react";

import { ResourceManager } from "@bod/core";

import { useAttendanceResource } from "../hooks/useAttendanceResource";

export function AttendanceRecords({
  resource,
  filters,
}: {
  resource: ResourceDefinition;
  filters?: ReactNode;
}) {
  return <ResourceManager filters={filters} resource={useAttendanceResource(resource)} />;
}
