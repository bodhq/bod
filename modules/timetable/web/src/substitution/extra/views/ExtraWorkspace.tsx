import {
  Badge,
  CreateButton,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  useAuthUser,
  usePagedRows,
  usePermissions,
  useReferenceNames,
  useTranslation,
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
  return (
    <Panel stack>
      <PanelHeader variant="page" title={t("extra.title")} description={t("extra.titleHint")} />
      <PanelToolbar>
        {can("timetable.extra.request") ? (
          <CreateButton onClick={() => setCreating(true)}>{t("extra.create")}</CreateButton>
        ) : undefined}
      </PanelToolbar>
      {list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : !list.data.length ? (
        <EmptyState
          title={t("extra.empty")}
          description={can("timetable.extra.request") ? t("extra.approvalHint") : undefined}
        />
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
                badge={<Badge kind="status">{t(`extra.status.${row.status}`)}</Badge>}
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

                {row.note && <p>{row.note}</p>}
              </RecordRow>
            ))}
          </ul>
          <LoadMore {...list.continuation} />
        </>
      )}
      {creating && <ExtraForm onClose={() => setCreating(false)} />}
      {selected && <ExtraDetail id={selected} onClose={() => setSelected("")} />}
    </Panel>
  );
}
