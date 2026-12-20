import {
  addDays,
  isSchoolDate,
  personIdFor,
  useAuthUser,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { scheduleQueries } from "../../../schedule/queries";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { canProposeChange } from "../../lessons/model";
import { requestApi } from "../api";

export function useTeacherRequests(period: { from: string; to: string }) {
  const user = useAuthUser();
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [offset, setOffset] = useState(0);
  const valid =
    isSchoolDate(period.from) &&
    isSchoolDate(period.to) &&
    period.from <= period.to &&
    period.to <= addDays(period.from, 92);
  const schedule = useQuery({
    ...scheduleQueries.week(period.from, valid ? addDays(period.to, 1) : period.from, "", true),
    enabled: valid,
  });
  const requests = useQuery({
    queryKey: [...workspaceKey, "own-change-requests", offset],
    queryFn: ({ signal }) => requestApi.proposals({ query: { offset, limit: 20 }, signal }),
  });
  const withdraw = useMutation({
    mutationFn: async (id: string) => {
      const context = await requestApi.requestContext(id);
      if (!context.allowed_decisions.includes("withdraw")) {
        await requests.refetch();
        return;
      }
      return command(
        `withdraw:${id}`,
        context.current_revision,
        { decision: "withdraw" as const, note: null },
        (body) => requestApi.decide({ path: { request_id: id }, body }),
      );
    },
    onSuccess: async () => {
      await refresh();
    },
  });
  const teacher = personIdFor(user);
  const lessons = useMemo(
    () => (schedule.data ?? []).filter((lesson) => canProposeChange(lesson, teacher)),
    [schedule.data, teacher],
  );
  return {
    valid,
    schedule,
    lessons,
    requests,
    withdraw,
    offset,
    setOffset,
    refresh,
  };
}
