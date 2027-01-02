import type { ChannelRead } from "@bod/api-client";
import type { useChannelDirectory } from "../api";

import { searchText } from "@bod/core";
import { useState } from "react";

export function useTeamNavigation(
  directory: ReturnType<typeof useChannelDirectory>,
  teamId: string,
  selected: string,
) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [collapsedResults, setCollapsedResults] = useState<Set<string>>(new Set());
  const search = (value: string) => {
    setQuery(value);
    setCollapsedResults(new Set());
  };
  const term = searchText(query);
  const current = directory.channels.get(selected)?.team_id || teamId;
  const byTeam = new Map<string, ChannelRead[]>();
  for (const channel of directory.channels.values()) {
    const list = byTeam.get(channel.team_id) ?? [];
    list.push(channel);
    byTeam.set(channel.team_id, list);
  }
  const visible = (directory.teams.data ?? [])
    .flatMap((team) => {
      const teamMatch = searchText(team.name).includes(term);
      const channels = (byTeam.get(team.id) ?? []).filter(
        (row) => teamMatch || searchText(row.name).includes(term),
      );
      return teamMatch || channels.length ? [{ team, channels }] : [];
    })
    .sort((a, b) => Number(!!a.team.archived_at) - Number(!!b.team.archived_at));

  const initial = current || visible.find(({ team }) => !team.archived_at)?.team.id;
  const groups = visible.map(({ team, channels }) => {
    const open = term ? !collapsedResults.has(team.id) : (expanded[team.id] ?? team.id === initial);
    return {
      team,
      channels,
      open,
      toggle: () => {
        if (term) {
          const next = new Set(collapsedResults);
          if (open) next.add(team.id);
          else next.delete(team.id);
          setCollapsedResults(next);
          return;
        }
        setExpanded((previous) => ({ ...previous, [team.id]: !open }));
      },
      reveal: () => {
        setExpanded((previous) => ({ ...previous, [team.id]: true }));
        search("");
      },
    };
  });

  return { query, search, term, groups, current };
}
