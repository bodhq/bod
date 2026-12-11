import type {
  ChangeTeamMember,
  ChannelCreate,
  ChannelMemberCapabilities,
  ChannelPermissionRead,
  ChannelRead,
  RevisionCommand,
  SetChannelPermission,
  TeachingTeamPreview,
  TeamCreate,
  TeamMemberRead,
  TeamMembershipResult,
  TeamRead,
  TeamSyncCommand,
  TeamSyncPreview,
} from "@bod/api-client";

import { collectPages, request, useDomainCommand, usePagedCollection } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const path = "/api/v1/communication/teams";
export const useTeams = () =>
  useQuery({
    queryKey: ["communication", "teams"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) => request<TeamRead[]>("GET", path, { signal, query: { offset, limit } }),
        signal,
      ),
  });
export const useChannels = (teamId: string) =>
  useQuery({
    queryKey: ["communication", "channels", teamId],
    queryFn: ({ signal }) =>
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
export const useTeamMembers = (teamId: string) =>
  usePagedCollection<TeamMemberRead>("communication", `${path}/${teamId}/members`);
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
        limit: 100,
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
export function useTeamActions() {
  const command = useDomainCommand("communication");
  return {
    ...command,
    create: (body: Omit<TeamCreate, "command_id">) =>
      command.mutateAsync({ path, body }) as Promise<TeamRead>,
    channel: (id: string, body: Omit<ChannelCreate, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/channels`, body }) as Promise<ChannelRead>,
    archive: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/archive`, body }) as Promise<TeamRead>,
    member: (id: string, body: Omit<ChangeTeamMember, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/members`, body }) as Promise<TeamMembershipResult>,
    sync: (id: string, body: Omit<TeamSyncCommand, "command_id">) =>
      command.mutateAsync({ path: `${path}/${id}/sync`, body }) as Promise<TeamSyncPreview>,
    permission: (id: string, channelId: string, body: Omit<SetChannelPermission, "command_id">) =>
      command.mutateAsync({
        path: `${path}/${id}/channels/${channelId}/permissions`,
        body,
      }) as Promise<ChannelPermissionRead>,
  };
}
