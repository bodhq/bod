import type { ConfirmFamilyLinks, FamilyLinkChange, FamilyPlan } from "@bod/api-client";

import {
  recordQueries,
  request,
  rowLabel,
  searchText,
  toast,
  useConfirm,
  useDomainCommand,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { useSchoolDirectory } from "../../people/hooks/useSchoolDirectory";

export function useStudentFamilies(initialStudentId?: string) {
  const { t } = useTranslation("school");
  const { getResource } = useRecordCatalog();
  const resource = getResource("parent_students");
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const can = usePermissions();
  const [focus, setFocus] = useQueryValue("zak");
  const [search, setSearch] = useState("");
  const [parentSearch, setParentSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const { directory, byPerson } = useSchoolDirectory();
  const links = useQuery(recordQueries.all(resource));
  const users = useMemo(
    () => [...byPerson.values()].sort((a, b) => rowLabel(a).localeCompare(rowLabel(b))),
    [byPerson],
  );
  const focusedId = initialStudentId ?? focus;
  const target = byPerson.get(focusedId) ?? users.find((item) => item.accountId === focusedId);
  const students = users.filter(
    (user) =>
      (user.registryId || user.roles?.includes("student")) && (!focusedId || user === target),
  );
  const byStudent = useMemo(() => {
    const grouped = new Map<string, NonNullable<typeof links.data>>();
    for (const row of links.data ?? []) {
      const id = String(row.student_id);
      const group = grouped.get(id) ?? [];
      group.push(row);
      grouped.set(id, group);
    }
    return grouped;
  }, [links.data]);
  const parentsFor = (id: string) => byStudent.get(id) ?? [];
  const selected = students.find((user) => user.id === editing);
  const currentIds = editing ? parentsFor(editing).map((link) => String(link.parent_id)) : [];
  const dirty =
    !!editing &&
    (originalIds.length !== selectedIds.length ||
      originalIds.some((id) => !selectedIds.includes(id)));
  const parents = users.filter(
    (user) =>
      currentIds.includes(user.id) ||
      (user.id !== editing &&
        user.is_active &&
        (user.roles.includes("parent") || user.roles.includes("contact"))),
  );
  const matches = (user: (typeof users)[number], query: string) =>
    searchText(
      `${rowLabel(user)} ${user.username ?? ""} ${user.recordCode ?? ""} ${user.email ?? ""}`,
    ).includes(searchText(query));
  const filtered = students.filter(
    (user) =>
      matches(user, search) ||
      parentsFor(user.id).some((link) => {
        const parent = byPerson.get(String(link.parent_id));
        return parent && matches(parent, search);
      }),
  );
  const changes: FamilyLinkChange[] = !editing
    ? []
    : [
        ...selectedIds
          .filter((id) => !originalIds.includes(id))
          .map((parent_id) => ({ parent_id, student_id: editing, operation: "link" as const })),
        ...originalIds
          .filter((id) => !selectedIds.includes(id))
          .map((parent_id) => ({ parent_id, student_id: editing, operation: "unlink" as const })),
      ];
  const preview = useQuery({
    queryKey: [...workspaceKey, "family-preview", changes],
    enabled: dirty && changes.length <= 500,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      request<FamilyPlan>("POST", "/api/v1/school/family-links/preview", {
        signal,
        body: { changes },
      }),
  });
  const command = useDomainCommand("module-records");
  const ready =
    dirty &&
    changes.length <= 500 &&
    preview.isSuccess &&
    !preview.isFetching &&
    preview.data.confirmation_available &&
    !!preview.data.changes.length;
  const save = useMutation({
    mutationFn: async () => {
      if (!ready) throw new Error(t("families.check"));
      const body: Omit<ConfirmFamilyLinks, "command_id"> = {
        changes,
        expected_revision: preview.data.preview_revision,
      };
      await command.mutateAsync({ path: "/api/v1/school/family-links/confirm", body });
      await refresh();
    },
    onSuccess: () => {
      setEditing(null);
      toast.success(t("families.saved"));
    },
  });
  useUnsavedChanges(dirty && !save.isPending);
  function close() {
    if (save.isPending) return;
    if (!dirty) {
      setEditing(null);
      return;
    }
    confirm({
      title: t("families.discardTitle"),
      description: t("families.discardDescription"),
      confirmLabel: t("families.discard"),
      destructive: true,
      onConfirm: () => setEditing(null),
    });
  }
  function edit(id: string) {
    const ids = parentsFor(id).map((link) => String(link.parent_id));
    setSelectedIds(ids);
    setOriginalIds(ids);
    setParentSearch("");
    save.reset();
    setEditing(id);
  }
  return {
    directory,
    links,
    byPerson,

    focused: !!focus && !initialStudentId,
    showAll: () => {
      setFocus("", { familyAccess: "" });
      setSearch("");
    },
    users,
    parentsFor,
    filtered,
    selected,
    parents: parents.filter((parent) => matches(parent, parentSearch)),
    search,
    setSearch,
    parentSearch,
    setParentSearch,
    selectedIds,
    setSelectedIds,
    dirty,
    preview,
    ready,
    changes,
    save,
    edit,
    close,
    canManage: can("school.manage"),
  };
}
