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

import { useAuthStore, useDomainCommand, usePagedRows } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { submissionQueries } from "../../submissions/api";
import { assignmentApi, assignmentWorkflowQueries } from "../api";

export function useAssignments() {
  const session = useAuthStore((state) => state.sessionVersion);
  return useQuery(assignmentWorkflowQueries.inbox(session));
}

export function useSubmissions(id: string, enabled = true) {
  const session = useAuthStore((state) => state.sessionVersion);
  return usePagedRows((offset) => ({
    ...submissionQueries.list(id, session, offset),
    enabled,
  }));
}

export function useSubmissionHistory(id: string, student: string, enabled = true) {
  const session = useAuthStore((state) => state.sessionVersion);
  return usePagedRows((offset) => ({
    ...submissionQueries.history(id, student, session, offset),
    enabled,
  }));
}

export function useAssignmentActions() {
  const command = useDomainCommand("assignments");
  function send<T extends Record<string, unknown>>(
    key: string[],
    body: T,
    execute: (payload: T & { command_id: string }) => Promise<unknown>,
  ) {
    return command.mutateAsync({
      key,
      body,
      execute: (command_id) => execute({ ...body, command_id }),
    });
  }
  return {
    ...command,
    create: (body: Omit<AssignmentCreate, "command_id">) =>
      send(["create"], body, assignmentApi.create),
    publish: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      send(["publish", id], body, (payload) => assignmentApi.publish(id, payload)),
    feedback: (id: string, body: Omit<Feedback, "command_id">) =>
      send(["feedback", id], body, (payload) => assignmentApi.feedback(id, payload)),
    returnWork: (id: string, body: Omit<Feedback, "command_id">) =>
      send(["returnWork", id], body, (payload) => assignmentApi.returnWork(id, payload)),
    update: (id: string, body: Omit<AssignmentUpdate, "command_id">) =>
      send(["update", id], body, (payload) => assignmentApi.update(id, payload)),
    lifecycle: (id: string, body: Omit<AssignmentLifecycle, "command_id">) =>
      send(["lifecycle", id], body, (payload) => assignmentApi.lifecycle(id, payload)),
    createWorkGroup: (id: string, body: Omit<WorkGroupCreate, "command_id">) =>
      send(["createWorkGroup", id], body, (payload) => assignmentApi.createWorkGroup(id, payload)),
    linkLesson: (id: string, body: Omit<LinkLesson, "command_id">) =>
      send(["linkLesson", id], body, (payload) => assignmentApi.linkLesson(id, payload)),
    linkChannel: (id: string, body: Omit<LinkChannel, "command_id">) =>
      send(["linkChannel", id], body, (payload) => assignmentApi.linkChannel(id, payload)),
  };
}
