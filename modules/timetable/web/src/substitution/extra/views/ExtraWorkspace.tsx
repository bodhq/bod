import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useTeachingChoices } from "../../../workspace/hooks/useTeachingChoices";
import { extraApi } from "../api";
import { ExtraDetail } from "../components/ExtraDetail";
import { ExtraForm } from "../components/ExtraForm";

export function ExtraWorkspace() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const teaching = useTeachingChoices(schoolRole(useAuthUser()) === "teacher");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const names = useReferenceNames(["teaching_groups", "subjects"]);
  const list = useQuery({
    queryKey: [...workspaceKey, "extra-requests", offset],
    queryFn: ({ signal }) => extraApi.list(offset, signal),
  });
  if (creating) return <ExtraForm onClose={() => setCreating(false)} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("extra.title")}
        description={t("extra.approvalHint")}
        actions={
          can("timetable.extra.request") ? (
            <Button onClick={() => setCreating(true)}>{t("extra.create")}</Button>
          ) : undefined
        }
      />
      {list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : !list.data.length ? (
        <EmptyState title={t("extra.empty")} />
      ) : (
        <>
          <ul className="ui-plain-list">
            {list.data.map((row) => (
              <RecordRow
                key={row.id}
                title={
                  names.subjects?.[row.subject_id] ??
                  teaching.subjects[row.subject_id] ??
                  t("extra.title")
                }
                actions={
                  <NavigationButton size="default" onClick={() => setSelected(row.id)}>
                    {t("extra.open")}
                  </NavigationButton>
                }
              >
                {(names.teaching_groups?.[row.group_id] || teaching.groups[row.group_id]) && (
                  <p>{names.teaching_groups?.[row.group_id] || teaching.groups[row.group_id]}</p>
                )}
                <p>
                  <DateText value={row.starts_at} includeTime />
                  {" – "}
                  <DateText value={row.ends_at} includeTime />
                </p>
                <p>{t(`extra.status.${row.status}`)}</p>
                {row.note && <p>{row.note}</p>}
              </RecordRow>
            ))}
          </ul>
          <Pagination
            offset={offset}
            pageSize={20}
            count={list.data.length}
            pending={list.isFetching}
            onChange={setOffset}
          />
        </>
      )}
      {selected && <ExtraDetail id={selected} onClose={() => setSelected("")} />}
    </Panel>
  );
}
