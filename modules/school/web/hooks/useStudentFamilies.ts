import type { IssuedAccount } from "@bod/api-client/types.gen";

import {
  recordQueries,
  request,
  useConfirm,
  useRecordCatalog,
  useSearchParams,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

export function useStudentFamilies(initialStudentId?: string) {
  const queryClient = useQueryClient();
  const { getResource } = useRecordCatalog();
  const resource = getResource("parent_students");
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedAccount | null>(null);
  const [search, setSearch] = useState("");
  const params = useSearchParams();
  const [studentId, setStudentId] = useState(initialStudentId ?? params.get("zak") ?? "");
  const [parentId, setParentId] = useState("");
  const accounts = useQuery(recordQueries.directory());
  const links = useQuery(recordQueries.all(resource));
  const assign = useMutation({
    mutationFn: async ({ student, parent }: { student: string; parent: string }) => {
      await request("POST", resource.path, {
        body: resource.parseCreate({ student_id: student, parent_id: parent }),
      });
      await refresh();
    },
    onSuccess: () => setParentId(""),
  });
  return {
    queryClient,
    resource,
    refresh,
    confirm,
    creatingFor,
    setCreatingFor,
    issued,
    setIssued,
    search,
    setSearch,
    studentId,
    setStudentId,
    parentId,
    setParentId,
    accounts,
    links,
    assign,
  };
}
