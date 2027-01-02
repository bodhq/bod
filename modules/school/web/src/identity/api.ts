import type {
  AuthorityCommand,
  CorrectionRead,
  DecideCorrectionWritable,
  FieldRead,
  RespondCorrectionWritable,
  RevealIdentityWritable,
  SubmitCorrectionWritable,
  VerifyFieldWritable,
} from "@bod/api-client";

import {
  attestApiV1SchoolIdentityAuthoritiesGrantIdPost,
  decideApiV1SchoolCorrectionRequestsRequestIdDecisionPost,
  myRecordApiV1SchoolMyRecordsStudentIdGet,
  myRecordsApiV1SchoolMyRecordsGet,
  ownRequestsApiV1SchoolMyRecordsStudentIdCorrectionRequestsGet,
  queueApiV1SchoolCorrectionRequestsGet,
  requestCorrectionApiV1SchoolMyRecordsStudentIdCorrectionRequestsPost,
  respondApiV1SchoolMyCorrectionRequestsRequestIdRespondPost,
  revealApiV1SchoolIdentityRecordsStudentIdFieldRevealPost,
  schoolRecordApiV1SchoolIdentityRecordsStudentIdFieldGet,
  verifyRecordApiV1SchoolIdentityRecordsStudentIdFieldPut,
} from "@bod/api-client/sdk.gen";
import { apiData, apiClient as client, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export type Field = FieldRead["field"];
export type QueueFilter = { status?: CorrectionRead["status"]; field?: Field; student_id?: string };
const options = { gcTime: 0, retry: false, staleTime: 0 } as const;
const key = [...workspaceKey, "identity"];
export const records = {
  mine: () =>
    queryOptions({
      ...options,
      queryKey: [...key, "mine"],
      queryFn: async ({ signal }) =>
        apiData(await myRecordsApiV1SchoolMyRecordsGet({ client, signal })),
    }),
  fields: (student_id: string) =>
    queryOptions({
      ...options,
      queryKey: [...key, "fields", student_id],
      queryFn: async ({ signal }) =>
        apiData(
          await myRecordApiV1SchoolMyRecordsStudentIdGet({ client, signal, path: { student_id } }),
        ),
    }),
  requests: (student_id: string) =>
    queryOptions({
      ...options,
      queryKey: [...key, "requests", student_id],
      queryFn: async ({ signal }) =>
        apiData(
          await ownRequestsApiV1SchoolMyRecordsStudentIdCorrectionRequestsGet({
            client,
            signal,
            path: { student_id },
          }),
        ),
    }),
  queue: (filters: QueueFilter, offset: number) =>
    queryOptions({
      ...options,
      queryKey: [...key, "queue", filters, offset],
      queryFn: async ({ signal }) =>
        apiData(
          await queueApiV1SchoolCorrectionRequestsGet({
            client,
            signal,
            query: { ...filters, limit: 20, offset },
          }),
        ),
    }),
  school: (student_id: string, field: Field) =>
    queryOptions({
      ...options,
      queryKey: [...key, "school", student_id, field],
      queryFn: async ({ signal }) =>
        apiData(
          await schoolRecordApiV1SchoolIdentityRecordsStudentIdFieldGet({
            client,
            signal,
            path: { student_id, field },
          }),
        ),
    }),
  submit: async (student_id: string, body: SubmitCorrectionWritable) =>
    apiData(
      await requestCorrectionApiV1SchoolMyRecordsStudentIdCorrectionRequestsPost({
        client,
        path: { student_id },
        body,
      }),
    ),
  respond: async (request_id: string, body: RespondCorrectionWritable) =>
    apiData(
      await respondApiV1SchoolMyCorrectionRequestsRequestIdRespondPost({
        client,
        path: { request_id },
        body,
      }),
    ),
  decide: async (request_id: string, body: DecideCorrectionWritable) =>
    apiData(
      await decideApiV1SchoolCorrectionRequestsRequestIdDecisionPost({
        client,
        path: { request_id },
        body,
      }),
    ),
  attest: async (grant_id: string, body: AuthorityCommand) =>
    apiData(
      await attestApiV1SchoolIdentityAuthoritiesGrantIdPost({ client, path: { grant_id }, body }),
    ),
  verify: async (student_id: string, field: Field, body: VerifyFieldWritable) =>
    apiData(
      await verifyRecordApiV1SchoolIdentityRecordsStudentIdFieldPut({
        client,
        path: { student_id, field },
        body,
      }),
    ),
  reveal: async (
    student_id: string,
    field: Field,
    body: RevealIdentityWritable,
    signal: AbortSignal,
  ) =>
    apiData(
      await revealApiV1SchoolIdentityRecordsStudentIdFieldRevealPost({
        client,
        path: { student_id, field },
        body,
        signal,
      }),
    ),
};

export const myRecordsQuery = records.mine;
