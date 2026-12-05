"use client";
import type { IssuedAccount } from "@bod/api-client/types.gen";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { request } from "@/core/records/api";
import { useRecordCatalog } from "@/core/records/catalog";
import { useWorkspaceRefresh } from "@/core/records/hooks";
import { recordQueries } from "@/core/records/queries";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";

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
