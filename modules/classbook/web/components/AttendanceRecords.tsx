import type { ResourceDefinition } from "@bod/core";

import { ResourceManager } from "@bod/core";

import { useAttendanceResource } from "../hooks/useAttendanceResource";

export function AttendanceRecords({ resource }: { resource: ResourceDefinition }) {
  return <ResourceManager resource={useAttendanceResource(resource)} />;
}
