import type { GroupMention } from "@bod/api-client";

import {
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  Select,
  today,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useRosterGroups } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { groupAudience } from "../queries";

export function GroupAudience({
  conversation,
  insert,
  close,
}: {
  conversation: string;
  insert: (group: GroupMention, name: string) => void;
  close: () => void;
}) {
  const { t } = useTranslation("communication");
  const manager = usePermissions()("school.manage");
  const roster = useRosterGroups();
  const groups = new Map<string, string>();
  for (const row of roster) {
    // trida se zminuje pres navazanou vyukovou skupinu, nikdy pres id tridy
    const id =
      row.kind === "group" && (manager || row.course)
        ? row.id
        : manager
          ? row.candidateGroupId
          : undefined;
    if (id && !groups.has(id)) groups.set(id, row.name);
  }
  const [selected, select] = useState("");
  const group = groups.get(selected);
  const day = today();
  const mention: GroupMention | undefined =
    group === undefined
      ? undefined
      : {
          type: "group",
          group_id: selected,
          on_date: day,
        };
  const preview = useQuery(groupAudience(conversation, mention ? [mention] : []));
  return (
    <Dialog open title={t("shared.mention")} onClose={close} size="compact">
      {groups.size ? (
        <Select searchable label={t("groupMention")} value={selected} onValueChange={select}>
          <option value="">{t("shared.choose")}</option>
          {Array.from(groups, ([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      ) : (
        <EmptyState title={t("shared.noGroups")} />
      )}
      {group &&
        (preview.isError ? (
          <ErrorState error={preview.error} onRetry={preview.refetch} />
        ) : preview.data === undefined ? (
          <LoadingState />
        ) : (
          <p role="status">{t("notice.people", { count: preview.data.count })}</p>
        ))}
      <FormActions
        onCancel={close}
        disabled={
          !group || preview.fetchStatus !== "idle" || !preview.data?.count || !!preview.error
        }
        submitLabel={t("shared.mention")}
        onSubmit={() => {
          if (group && mention) insert(mention, group);
          close();
        }}
      />
    </Dialog>
  );
}
