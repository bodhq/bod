import type {
  AssignmentCreate,
  AssignmentLifecycle,
  AssignmentRead,
  AssignmentUpdate,
  Feedback,
  LinkChannel,
  LinkLesson,
  RevisionCommand,
  SubmissionHistoryRead,
  SubmissionRead,
  SubmitAssignment,
  WorkGroupCreate,
} from "@bod/api-client";

import { collectPages, request, useCollectionSeries, useDomainCommand } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export const useAssignments = () =>
  useQuery({
    queryKey: ["assignments", "inbox"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<AssignmentRead[]>("GET", "/api/v1/assignments", {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });

export const useSubmissions = (id: string, enabled = true) =>
  useCollectionSeries<SubmissionRead>(
    "assignments",
    `/api/v1/assignments/${id}/submissions`,
    {},
    enabled,
  );
export const useSubmissionHistory = (id: string, enabled = true) =>
  useCollectionSeries<SubmissionHistoryRead>(
    "assignments",
    `/api/v1/assignments/submissions/${id}/history`,
    {},
    enabled,
  );
export function useAssignmentActions() {
  const command = useDomainCommand("assignments");
  return {
    ...command,
    create: (body: Omit<AssignmentCreate, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/assignments", body }),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/publish`, body }),
    submit: (id: string, body: Omit<SubmitAssignment, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/submissions`, body }),
    feedback: (id: string, body: Omit<Feedback, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/submissions/${id}/feedback`, body }),
    returnWork: (id: string, body: Omit<Feedback, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/submissions/${id}/return`, body }),
    update: (id: string, body: Omit<AssignmentUpdate, "command_id">) =>
      command.mutateAsync({ method: "PATCH", path: `/api/v1/assignments/${id}`, body }),
    lifecycle: (id: string, body: Omit<AssignmentLifecycle, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/lifecycle`, body }),
    createWorkGroup: (id: string, body: Omit<WorkGroupCreate, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/work-groups`, body }),
    linkLesson: (id: string, body: Omit<LinkLesson, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/lesson-link`, body }),
    linkChannel: (id: string, body: Omit<LinkChannel, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/assignments/${id}/channel-link`, body }),
  };
}
