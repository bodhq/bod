import { usePermissions } from "@bod/core";
import { useRecipientPreview, useRosterGroups } from "@bod/school";

import { usePeopleAccounts } from "./usePeopleAccounts";

export function useInviteRoster(scope: string, people: readonly { id: string }[]) {
  const groups = useRosterGroups();
  const manage = usePermissions()("school.manage");
  const { accounts, roleLabel, directory } = usePeopleAccounts();
  const options = groups.filter((row) => row.course || manage || directory.allowed);
  const group = options.find((row) => row.id === scope);
  const scoped = !!group && (manage || !!group.course);
  const preview = useRecipientPreview("communication", scoped ? group : undefined);
  const roster = !group ? null : scoped ? preview : directory;
  const waiting = !!roster && (roster.isPending || roster.isFetching);
  const memberIds = new Set<string>();
  if (group && !waiting && !roster?.error) {
    if (scoped) {
      for (const person of preview.data?.items ?? []) memberIds.add(person.id);
    } else {
      for (const [id, account] of accounts)
        if (account.personId && group.members.has(account.personId)) memberIds.add(id);
    }
  }
  const eligible = group ? people.filter((person) => memberIds.has(person.id)).length : 0;
  const summary = scoped && !waiting && !preview.isError ? preview.data : undefined;
  return { accounts, roleLabel, group, options, memberIds, eligible, waiting, roster, summary };
}
