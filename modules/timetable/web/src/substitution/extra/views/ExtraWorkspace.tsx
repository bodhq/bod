import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useAuthUser,
  usePagedRows,
  usePermissions,
  useReferenceNames,
  useTranslation,
  ValueText,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useState } from "react";

import { useTeachingChoices } from "../../../workspace/hooks/useTeachingChoices";
import { extraApi, extraLimits } from "../api";
import { ExtraDetail } from "../components/ExtraDetail";
import { ExtraForm } from "../components/ExtraForm";

export function ExtraWorkspace() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const teaching = useTeachingChoices(schoolRole(useAuthUser()) === "teacher");

  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const names = useReferenceNames(["teaching_groups", "subjects"]);
  const list = usePagedRows(
    (offset) => ({
      queryKey: [...workspaceKey, "extra-requests", offset],
      queryFn: ({ signal }) => extraApi.list(offset, signal),
    }),
    extraLimits.page,
  );
  if (creating) return <ExtraForm onClose={() => setCreating(false)} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        variant="page"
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
                <ValueText emphasis>{t(`extra.status.${row.status}`)}</ValueText>
                {row.note && <p>{row.note}</p>}
              </RecordRow>
            ))}
          </ul>
          <LoadMore {...list.continuation} />
        </>
      )}
      {selected && <ExtraDetail id={selected} onClose={() => setSelected("")} />}
    </Panel>
  );
}
