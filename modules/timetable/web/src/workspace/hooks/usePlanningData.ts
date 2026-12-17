import type { Row } from "@bod/core";

import {
  recordQueries,
  usePermissions,
  useRecordCatalog,
  useRecordData,
  useRecordScope,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { workspaceApi } from "../api";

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
  schoolYearId,
}: {
  collections?: string[];
  includeDirectory?: boolean;
  schoolYearId?: string;
} = {}) {
  const can = usePermissions();
  const { getResource } = useRecordCatalog();
  const scope = useRecordScope();
  const yearId = schoolYearId ?? String(scope?.defaults.school_year_id ?? "");
  const contextEnabled = can("timetable.edit") && !!yearId;
  const catalogs = ["school_years", "subjects", "teaching_groups", "rooms", "room_types"];
  const contextual = (id: string) =>
    contextEnabled && catalogs.includes(id) && !can(getResource(id).permission);
  const data = useRecordData(collections.filter((id) => !contextual(id)));
  const context = useQuery({
    queryKey: [...workspaceKey, "planning-resources", yearId],
    queryFn: ({ signal }) => workspaceApi.resources(yearId, signal),
    enabled: contextEnabled,
  });
  const readContext: Record<string, Row[]> = {
    school_years: context.data ? [context.data.school_year] : [],
    subjects: context.data?.subjects ?? [],
    teaching_groups: (context.data?.groups ?? []).map((group) => ({
      ...group,
      school_year_id: yearId,
    })),
    rooms: context.data?.rooms ?? [],
    room_types: context.data?.room_types ?? [],
    users: (context.data?.teachers ?? []).map((teacher) => ({ ...teacher, is_teacher: true })),
  };
  const directoryEnabled = includeDirectory && !contextEnabled && can("users.manage");
  const directory = useQuery({
    ...recordQueries.directory(),
    enabled: directoryEnabled,
  });
  const available = (id: string) => (contextual(id) ? context.isSuccess : data.available(id));
  return {
    ...data,
    available,
    loading:
      data.loading ||
      (contextEnabled && context.isPending) ||
      (directoryEnabled && directory.isPending),
    errors: [
      ...data.errors,
      ...(contextEnabled && context.isError ? ["planning-resources"] : []),
      ...(directoryEnabled && directory.isError ? ["users"] : []),
    ],
    retry: () =>
      Promise.all([
        data.retry(),
        ...(contextEnabled ? [context.refetch()] : []),
        ...(directoryEnabled ? [directory.refetch()] : []),
      ]),
    rows: (id: string): Row[] =>
      id === "users"
        ? contextEnabled
          ? (readContext.users ?? [])
          : (directory.data ?? [])
        : contextual(id)
          ? (readContext[id] ?? [])
          : data.rows(id),
    canSchool: can("school.manage"),
    canRooms: can("rooms.manage"),
    membershipAvailable: [
      "teaching_groups",
      "teaching_group_memberships",
      "class_enrollments",
    ].every(data.available),
  };
}
