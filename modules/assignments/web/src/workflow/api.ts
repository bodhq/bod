import type {
  AssignmentCreate,
  AssignmentLifecycle,
  AssignmentUpdate,
  Feedback,
  LinkChannel,
  LinkLesson,
  RevisionCommand,
  WorkGroupCreate,
} from "@bod/api-client";

import {
  assignmentLifecycleApiV1AssignmentsAssignmentIdLifecyclePost,
  assignmentsApiV1AssignmentsGet,
  createApiV1AssignmentsPost,
  createWorkGroupApiV1AssignmentsAssignmentIdWorkGroupsPost,
  feedbackApiV1AssignmentsSubmissionsSubmissionIdFeedbackPost,
  getAssignmentVersionApiV1AssignmentsAssignmentIdVersionsNumberGet,
  linkChannelApiV1AssignmentsAssignmentIdChannelLinkPost,
  linkLessonApiV1AssignmentsAssignmentIdLessonLinkPost,
  listWorkGroupsApiV1AssignmentsAssignmentIdWorkGroupsGet,
  progressApiV1AssignmentsAssignmentIdProgressGet,
  publishApiV1AssignmentsAssignmentIdPublishPost,
  returnSubmissionApiV1AssignmentsSubmissionsSubmissionIdReturnPost,
  updateAssignmentApiV1AssignmentsAssignmentIdPatch,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const assignmentWorkflowQueries = {
  inbox: (session: number) =>
    queryOptions({
      queryKey: ["assignments", "inbox", session],
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await assignmentsApiV1AssignmentsGet({
                client: apiClient,
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  recipients: (id: string) =>
    queryOptions({
      queryKey: ["assignments", "recipients", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(async (offset, limit) => {
          const page = apiData(
            await progressApiV1AssignmentsAssignmentIdProgressGet({
              client: apiClient,
              path: { assignment_id: id },
              signal,
              query: { offset, limit },
            }),
          );
          return page.students;
        }, signal),
    }),
  groups: (id: string) =>
    queryOptions({
      queryKey: ["assignments", "work-groups", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listWorkGroupsApiV1AssignmentsAssignmentIdWorkGroupsGet({
                client: apiClient,
                path: { assignment_id: id },
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  version: (id: string, number: number) =>
    queryOptions({
      queryKey: ["assignments", "version", id, number],
      enabled: number > 0,
      queryFn: async ({ signal }) =>
        apiData(
          await getAssignmentVersionApiV1AssignmentsAssignmentIdVersionsNumberGet({
            client: apiClient,
            path: { assignment_id: id, number },
            signal,
          }),
        ),
    }),
};

export const assignmentApi = {
  create: async (body: AssignmentCreate) =>
    apiData(await createApiV1AssignmentsPost({ client: apiClient, body })),
  publish: async (assignment_id: string, body: RevisionCommand) =>
    apiData(
      await publishApiV1AssignmentsAssignmentIdPublishPost({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
  feedback: async (submission_id: string, body: Feedback) =>
    apiData(
      await feedbackApiV1AssignmentsSubmissionsSubmissionIdFeedbackPost({
        client: apiClient,
        path: { submission_id },
        body,
      }),
    ),
  returnWork: async (submission_id: string, body: Feedback) =>
    apiData(
      await returnSubmissionApiV1AssignmentsSubmissionsSubmissionIdReturnPost({
        client: apiClient,
        path: { submission_id },
        body,
      }),
    ),
  update: async (assignment_id: string, body: AssignmentUpdate) =>
    apiData(
      await updateAssignmentApiV1AssignmentsAssignmentIdPatch({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
  lifecycle: async (assignment_id: string, body: AssignmentLifecycle) =>
    apiData(
      await assignmentLifecycleApiV1AssignmentsAssignmentIdLifecyclePost({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
  createWorkGroup: async (assignment_id: string, body: WorkGroupCreate) =>
    apiData(
      await createWorkGroupApiV1AssignmentsAssignmentIdWorkGroupsPost({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
  linkLesson: async (assignment_id: string, body: LinkLesson) =>
    apiData(
      await linkLessonApiV1AssignmentsAssignmentIdLessonLinkPost({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
  linkChannel: async (assignment_id: string, body: LinkChannel) =>
    apiData(
      await linkChannelApiV1AssignmentsAssignmentIdChannelLinkPost({
        client: apiClient,
        path: { assignment_id },
        body,
      }),
    ),
};
