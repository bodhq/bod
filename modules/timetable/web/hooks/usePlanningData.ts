import type { Row } from "@bod/core";

import { recordQueries, usePermissions, useRecordData } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const ids = [
  "teaching_groups",
  "teaching_group_memberships",
  "class_enrollments",
  "classes",
  "subjects",
  "rooms",
  "room_types",
  "specializations",
];

export function usePlanningData({
  collections = ids,
  includeDirectory = true,
}: {
  collections?: string[];
  includeDirectory?: boolean;
} = {}) {
  const can = usePermissions();
  const data = useRecordData(collections);
  const directory = useQuery({
    ...recordQueries.directory(),
    enabled: includeDirectory && can("users.manage"),
  });
  return {
    ...data,
    loading: data.loading || (includeDirectory && can("users.manage") && directory.isPending),
    errors: [
      ...data.errors,
      ...(includeDirectory && can("users.manage") && directory.isError ? ["users"] : []),
    ],
    rows: (id: string): Row[] => (id === "users" ? (directory.data ?? []) : data.rows(id)),
    canSchool: can("school.manage"),
    canRooms: can("rooms.manage"),
    membershipAvailable: [
      "teaching_groups",
      "teaching_group_memberships",
      "class_enrollments",
    ].every(data.available),
  };
}
