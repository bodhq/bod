import type { ResourceDefinition, Row, WorkflowDefinition } from "../types";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePagedRows } from "../../api/hooks/usePageSeries";
import { PAGE_SIZE } from "../../api/pagination";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthUser } from "../../auth/store";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { listAllRows, listRows, workspaceKey } from "../api";
import { useRecordCatalog } from "../catalog";
import { recordQueries } from "../queries";
import { useReferenceNames } from "./useReferenceNames";
import { useWorkspaceRefresh } from "./useWorkspaceRefresh";

export type DetailSelection = {
  row: Row | null;
  onChange: (row: Row | null) => void;
};

export function useResourceManager({
  resource,
  bound = {},
  detailSelection,
}: {
  resource: ResourceDefinition;
  bound?: Row;
  detailSelection?: DetailSelection;
}) {
  const { workflows } = useRecordCatalog();
  const can = usePermissions();
  const user = useAuthUser();
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();

  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const [localDetail, setLocalDetail] = useState<Row | null>(null);
  const detail = detailSelection ? detailSelection.row : localDetail;
  const setDetail = detailSelection?.onChange ?? setLocalDetail;
  const [action, setAction] = useState<{ workflow: WorkflowDefinition; row: Row } | null>(null);
  const selection = editor?.row ?? detail;
  const current = useQuery(
    recordQueries.item(resource, can(resource.permission) ? selection : null, !!editor?.row),
  );
  const names = useReferenceNames(
    resource.readFields.flatMap((field) => (field.reference ? [field.reference] : [])),
  );
  const queryScope = [...workspaceKey, "records", resource.id, bound, !!search.trim()];
  const query = usePagedRows(
    (offset) => ({
      queryKey: [...queryScope, offset],
      queryFn: async ({ signal }) =>
        Object.keys(bound).length || search.trim()
          ? (await listAllRows(resource, signal)).filter((row) =>
              Object.entries(bound).every(([key, value]) => row[key] === value),
            )
          : listRows(resource, offset, signal),
      enabled: can(resource.permission),
    }),
    Object.keys(bound).length || search.trim() ? Infinity : PAGE_SIZE,
  );
  return {
    workflows,
    can,
    user,
    confirm,
    refresh,

    search,
    setSearch,
    editor,
    setEditor,
    detail,
    current,
    record: resource.detailFromList ? selection : current.data,
    setDetail,
    action,
    setAction,
    names,
    query,
  };
}
