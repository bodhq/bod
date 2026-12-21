import {
  i18n as moduleI18n,
  personIdFor,
  toast,
  useAuthStore,
  useAuthUser,
  useConfirm,
  useTranslation as useModuleTranslation,
  useQueryValue,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useClassbookStudent } from "../../workspace/hooks/useClassbookChildren";
import { classbookQueries } from "../../workspace/queries";
import { withdrawExcuse } from "../api";

export function useOwnExcuses() {
  useModuleTranslation("classbook");
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const {
    parent,
    children,
    available,
    child,
    requested: student,
    setStudent,
  } = useClassbookStudent(true);
  const ready = !parent || (student ? !!child : available.length > 0);
  const query = useQuery({ ...classbookQueries.myExcuses(), enabled: ready });
  const user = useAuthUser();
  const [status, setStatus] = useState("");
  const [requestedDetail, setDetail] = useQueryValue("request");
  const withdraw = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: withdrawExcuse,
    onSuccess: async (_data, _id, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      await refresh();
      if (version === useAuthStore.getState().sessionVersion)
        toast.success(moduleI18n.t("classbook:copy.theRequestWasWithdrawn"));
    },
  });
  const scoped =
    ready && query.isSuccess
      ? query.data.filter(
          (item) =>
            (!student || item.student_id === student) &&
            (!parent || available.some((child) => child.student_id === item.student_id)),
        )
      : [];
  const detail = scoped.some((item) => item.id === requestedDetail) ? requestedDetail : "";
  const requests = scoped
    .filter((item) => !status || item.status === status)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const name = (id: string) =>
    children.data?.find((child) => child.student_id === id)?.name ??
    (user && personIdFor(user) === id
      ? user.display_name || user.username
      : moduleI18n.t("classbook:copy.excuseRequest"));

  return {
    ready,
    hasRequests: scoped.length > 0,
    confirm,
    query,
    parent,
    children,
    student,
    setStudent,
    status,
    setStatus,
    detail,
    setDetail,
    withdraw,
    canWithdraw: (request: { status: string; requested_by: string }) =>
      request.status === "open" && request.requested_by === user?.id,
    requests,
    name,
  };
}
