import {
  recordQueries,
  removeRow,
  request,
  rowLabel,
  searchText,
  toast,
  useAuthStore,
  useConfirm,
  usePermissions,
  useRecordCatalog,
  useSearchParams,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

export function useStudentFamilies(initialStudentId?: string) {
  const { t } = useTranslation("school");
  const { getResource } = useRecordCatalog();
  const resource = getResource("parent_students");
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const can = usePermissions();
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const [parentSearch, setParentSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const accounts = useQuery(recordQueries.directory());
  const links = useQuery(recordQueries.all(resource));
  const users = accounts.data ?? [];
  const relations = links.data ?? [];
  const focusedId = initialStudentId ?? params.get("zak");
  const students = users.filter(
    (user) => user.roles?.includes("student") && (!focusedId || user.id === focusedId),
  );
  const parentsFor = (id: string) => relations.filter((link) => link.student_id === id);
  const selected = students.find((user) => user.id === editing);
  const currentIds = editing ? parentsFor(editing).map((link) => String(link.parent_id)) : [];
  const dirty =
    !!editing &&
    (originalIds.length !== selectedIds.length ||
      originalIds.some((id) => !selectedIds.includes(id)));
  const parents = users.filter(
    (user) => user.roles?.includes("parent") && (user.is_active || currentIds.includes(user.id)),
  );
  const matches = (user: (typeof users)[number], query: string) =>
    searchText(`${rowLabel(user)} ${user.username} ${user.email ?? ""}`).includes(
      searchText(query),
    );
  const filtered = students.filter(
    (user) =>
      matches(user, search) ||
      parentsFor(user.id).some((link) => {
        const parent = users.find((item) => item.id === link.parent_id);
        return parent && matches(parent, search);
      }),
  );
  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const sessionVersion = useAuthStore.getState().sessionVersion;
      const checkSession = () => {
        if (useAuthStore.getState().sessionVersion !== sessionVersion)
          throw new Error(t("families.sessionChanged"));
      };
      try {
        // nove vazby se ukladaji pred odebranim; pri chybe zustane vyber pro opakovani
        for (const id of selectedIds.filter(
          (id) => !originalIds.includes(id) && !currentIds.includes(id),
        )) {
          checkSession();
          await request("POST", resource.path, {
            body: resource.parseCreate({ student_id: editing, parent_id: id }),
          });
        }
        for (const link of parentsFor(editing).filter(
          (link) =>
            originalIds.includes(String(link.parent_id)) &&
            !selectedIds.includes(String(link.parent_id)),
        )) {
          checkSession();
          await removeRow(resource, link);
        }
      } finally {
        if (useAuthStore.getState().sessionVersion === sessionVersion) {
          await links.refetch();
          await refresh();
        }
      }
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
    accounts,
    links,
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
    save,
    edit,
    close,
    canManage: can("school.manage") && can("users.manage"),
  };
}
