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
  const groups = useRosterGroups().filter((row) => row.kind === "group" && (manager || row.course));
  const [selected, select] = useState("");
  const group = groups.find((row) => row.id === selected);
  const day = today();
  const mention: GroupMention | undefined = group && {
    type: "group",
    group_id: group.id,
    on_date: day,
  };
  const preview = useQuery(groupAudience(conversation, mention ? [mention] : []));
  return (
    <Dialog open title={t("shared.mention")} onClose={close} size="compact">
      {groups.length ? (
        <Select searchable label={t("groupMention")} value={selected} onValueChange={select}>
          <option value="">{t("shared.choose")}</option>
          {groups.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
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
        disabled={!group || preview.isFetching || !preview.data?.count || !!preview.error}
        submitLabel={t("shared.mention")}
        onSubmit={() => {
          if (group && mention) insert(mention, group.name);
          close();
        }}
      />
    </Dialog>
  );
}
