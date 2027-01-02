import type {
  ChannelCreate,
  ChannelIdentity,
  ChannelMemberCapabilities,
  ChannelRead,
  OwnershipChange,
  RevisionCommand,
  TeachingChoice,
  TeachingTeamPreview,
  TeamCreate,
  TeamEvent,
  TeamIdentity,
  TeamMemberRead,
  TeamRead,
  TeamSyncCommand,
  TeamSyncPreview,
} from "@bod/api-client";

import {
  zListTeamMembersApiV1CommunicationTeamsTeamIdMembersGetQuery as listTeamMembersQuery,
  zTeachingTeamPreviewApiV1CommunicationTeamsTeachingPreviewGetQuery as teachingTeamPreviewQuery,
} from "@bod/api-client/zod.gen";
import {
  collectPages,
  maxPageSize,
  request,
  useCollectionSeries,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useQueries, useQuery } from "@tanstack/react-query";

const path = "/api/v1/communication/teams";

export const useTeamHistory = (teamId: string) =>
  useCollectionSeries<TeamEvent>("communication", `${path}/${teamId}/history`);

export const useTeams = () =>
  useQuery({
    queryKey: ["communication", "teams"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) => request<TeamRead[]>("GET", path, { signal, query: { offset, limit } }),
        signal,
      ),
  });

const channelOptions = (teamId: string) => ({
  queryKey: ["communication", "channels", teamId],
  staleTime: 60_000,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    collectPages(
      (offset, limit) =>
        request<ChannelRead[]>("GET", `${path}/${teamId}/channels`, {
          signal,
          query: { offset, limit },
        }),
      signal,
    ),
  enabled: !!teamId && teamId !== "new",
});

export const useChannels = (teamId: string) => useQuery(channelOptions(teamId));

export function useChannelDirectory() {
  const teams = useTeams();
  const queries = useQueries({
    queries: (teams.data ?? []).map((team) => channelOptions(team.id)),
  });
  const channels = new Map<string, ChannelRead>();
  for (const query of queries)
    for (const row of query.data ?? []) channels.set(row.conversation_id, row);
  return {
    teams,
    channels,
    pending: teams.isPending || queries.some((q) => q.isPending),
    error: teams.error ?? queries.find((q) => q.error)?.error,
    retry: () => {
      if (teams.error) void teams.refetch();
      for (const q of queries) if (q.error) void q.refetch();
    },
  };
}

export const useTeamMembers = (teamId: string, enabled = true) =>
  useQuery({
    queryKey: ["communication", "team-members", teamId],
    enabled: !!teamId && enabled,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<TeamMemberRead[]>("GET", `${path}/${teamId}/members`, {
            signal,
            query: { offset, limit },
          }),
        signal,
        { pageSize: maxPageSize(listTeamMembersQuery) },
      ),
  });

export const teamApi = {
  preview: (
    schoolYear: string,
    group: string,
    subject: string,
    date: string,
    offset: number,
    signal?: AbortSignal,
  ) =>
    request<TeachingTeamPreview>("GET", `${path}/teaching-preview`, {
      signal,
      query: {
        school_year_id: schoolYear,
        group_id: group,
        subject_id: subject,
        context_date: date,
        offset,
        limit: maxPageSize(teachingTeamPreviewQuery),
      },
    }),
  syncPreview: (id: string, date: string, signal?: AbortSignal) =>
    request<TeamSyncPreview>("GET", `${path}/${id}/sync-preview`, {
      signal,
      query: { on_date: date },
    }),
  permissions: (teamId: string, channelId: string, signal?: AbortSignal) =>
    collectPages(
      (offset, limit) =>
        request<ChannelMemberCapabilities[]>(
          "GET",
          `${path}/${teamId}/channels/${channelId}/permissions`,
          { signal, query: { offset, limit } },
        ),
      signal,
    ),
};

export function useTeachingTeamPreview(course?: TeachingChoice) {
  const { t } = useTranslation("communication");
  return useQuery({
    queryKey: [
      "communication",
      "teaching-team-preview",
      course?.school_year_id,
      course?.group_id,
      course?.subject_id,
      course?.on_date,
    ],
    enabled: !!course,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (!course) throw new Error(t("teamRosterChanged"));
      const readPage = (offset: number) =>
        teamApi.preview(
          course.school_year_id,
          course.group_id,
          course.subject_id,
          course.on_date,
          offset,
          signal,
        );
      const first = await readPage(0);
      const students = [...first.students];
      while (students.length < first.total) {
        const page = await readPage(students.length);
        if (page.preview_revision !== first.preview_revision || !page.students.length)
          throw new Error(t("teamRosterChanged"));
        students.push(...page.students);
      }
      return { ...first, students };
    },
  });
}

export function useTeamActions() {
  const command = useDomainCommand("communication");
  return {
    ...command,
    editTeam: (id: string, body: Omit<TeamIdentity, "command_id">) =>
      command.mutateAsync({
        method: "PUT",
        path: `${path}/${id}/identity`,
        body,
      }) as Promise<TeamRead>,
    editChannel: (teamId: string, id: string, body: Omit<ChannelIdentity, "command_id">) =>
      command.mutateAsync({
        method: "PUT",
        path: `${path}/${teamId}/channels/${id}/identity`,
        body,
      }) as Promise<ChannelRead>,
    ownership: (teamId: string, body: Omit<OwnershipChange, "command_id">) =>
      command.mutateAsync({ path: `${path}/${teamId}/ownership`, body }) as Promise<TeamRead>,
    create: (body: Omit<TeamCreate, "command_id">) =>
      command.mutateAsync({ path, body }) as Promise<TeamRead>,
    channel: (id: string, body: Omit<ChannelCreate, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/channels`, body }) as Promise<ChannelRead>,
    archive: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/archive`, body }) as Promise<TeamRead>,
    restore: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/restore`, body }) as Promise<TeamRead>,
    sync: (id: string, body: Omit<TeamSyncCommand, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/sync`, body }) as Promise<TeamSyncPreview>,
  };
}

export function useOwnershipImpact(user: string) {
  return useQuery({
    queryKey: ["communication", "ownership-impact", user],
    enabled: !!user,
    gcTime: 0,
    queryFn: ({ signal }) =>
      request<import("@bod/api-client").OwnershipImpact[]>(
        "GET",
        `${path}/ownership-impact/${user}`,
        { signal },
      ),
  });
}
