import {
  DateText,
  DetailList,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { assignmentWorkflowQueries } from "../api";

export function AssignmentVersions({ id, current }: { id: string; current: number }) {
  const { t } = useTranslation("assignments");
  const [number, select] = useState(current);
  const query = useQuery(assignmentWorkflowQueries.version(id, number));
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("workflow.versions")} description={t("workflow.versionHint")} />
      <Select
        label={t("attempts.version")}
        value={String(number)}
        onValueChange={(value) => select(Number(value))}
      >
        {Array.from({ length: current }, (_, index) => current - index).map((value) => (
          <option key={value} value={value}>
            {t("workflow.versionNumber", { number: value })}
          </option>
        ))}
      </Select>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <p>{query.data.title}</p>
          <TextContent>{query.data.instructions}</TextContent>
          <DetailList
            items={[
              {
                key: "due",
                label: t("due"),
                value: <DateText value={query.data.due_at} includeTime />,
              },
              { key: "author", label: t("workflow.author"), value: query.data.created_by_name },
            ]}
          />
        </>
      )}
    </Panel>
  );
}
