import type { Row } from "@bod/core";

import {
  recordQueries,
  request,
  rowLabel,
  searchText,
  useAuthStore,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

export function useBulkEnrollment() {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const { getResource } = useRecordCatalog();
  const client = useQueryClient(),
    refresh = useWorkspaceRefresh();
  const resource = getResource("class_enrollments");
  const enrollments = useQuery(recordQueries.all(resource));
  const classes = useQuery(recordQueries.all(getResource("classes")));
  const accounts = useQuery(recordQueries.directory());
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [saved, setSaved] = useState(0);
  const [offset, setOffset] = useState(0);
  const from = scope?.interval.start ?? "",
    to = scope?.interval.end ?? "";
  const availableClasses = (classes.data ?? []).filter(
    (row) => row.school_year_id === scope?.defaults.school_year_id,
  );
  const occupied = (rows: Row[]) =>
    new Set(
      rows
        .filter(
          (row) => String(row.valid_from ?? "") < to && from < String(row.valid_to ?? "9999-12-31"),
        )
        .map((row) => String(row.student_id)),
    );
  const taken = occupied(enrollments.data ?? []);
  const candidates = (accounts.data ?? []).filter(
    (user) => user.is_active && user.roles?.includes("student") && !taken.has(user.id),
  );
  const visible = candidates.filter((user) =>
    searchText(`${rowLabel(user)} ${user.username}`).includes(searchText(search)),
  );
  const assign = useMutation({
    mutationFn: async () => {
      const session = useAuthStore.getState().sessionVersion;
      if (!scope || !availableClasses.some((row) => row.id === target) || !selected.length)
        throw new Error(t("enrollment.invalidTarget"));
      const snapshot = [...selected];
      const [fresh, users, freshClasses] = await Promise.all([
        client.fetchQuery({ ...recordQueries.all(resource), staleTime: 0 }),
        client.fetchQuery({ ...recordQueries.directory(), staleTime: 0 }),
        client.fetchQuery({ ...recordQueries.all(getResource("classes")), staleTime: 0 }),
      ]);
      if (
        !freshClasses.some(
          (row) => row.id === target && row.school_year_id === scope.defaults.school_year_id,
        )
      )
        throw new Error(t("enrollment.changed"));
      const already = (id: string) =>
        fresh.some(
          (row) =>
            row.student_id === id &&
            row.class_id === target &&
            row.valid_from === from &&
            row.valid_to === to,
        );
      const occupiedIds = occupied(fresh);
      if (
        snapshot.some(
          (id) =>
            !already(id) &&
            (occupiedIds.has(id) ||
              !users.some(
                (user) => user.id === id && user.is_active && user.roles?.includes("student"),
              )),
        )
      )
        throw new Error(t("enrollment.changed"));
      for (const id of snapshot) {
        if (useAuthStore.getState().sessionVersion !== session)
          throw new Error(t("enrollment.sessionChanged"));
        if (!already(id)) {
          const created = await request<Row>("POST", resource.path, {
            body: resource.parseCreate({
              student_id: id,
              class_id: target,
              valid_from: from,
              valid_to: to,
            }),
          });
          if (useAuthStore.getState().sessionVersion !== session) return;
          client.setQueryData<Row[]>(recordQueries.all(resource).queryKey, (previous) => [
            ...(previous ?? []),
            created,
          ]);
        }
        setSaved((count) => count + 1);
        setSelected((previous) => previous.filter((value) => value !== id));
      }
      await refresh();
    },
    onError: () => {
      void enrollments.refetch();
    },
  });
  useUnsavedChanges(selected.length > 0 || assign.isPending);
  return {
    scope,
    enrollments,
    classes,
    accounts,
    availableClasses,
    candidates,
    visible,
    target,
    setTarget,
    selected,
    setSelected,
    search,
    setSearch,
    offset,
    setOffset,
    saved,
    assign,
  };
}
